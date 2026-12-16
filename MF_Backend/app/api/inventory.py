import asyncio
import datetime
import logging
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.zoho_inventory_sync import sync_inventory_to_db
from app.auth import require_permission
from app.db import models
from app.db.database import SessionLocal, get_db
from app.services.zoho_outbox import enqueue_zoho_event
from app.services.zoho_outbox_worker import drain_zoho_outbox

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/inventory", tags=["Inventory Management"])

TransactionType = Literal["INWARD", "OUTWARD", "ADJUSTMENT", "RETURN", "DAMAGED"]


class StockAdjustmentSchema(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    transaction_type: TransactionType
    quantity: int = Field(ge=0)
    warehouse_location: str = "Virugambakkam Showroom"
    reference_id: Optional[str] = None
    notes: Optional[str] = None


class ZohoItemSyncRequest(BaseModel):
    create_missing: bool = False


def _trigger_outbox_drain_soon() -> None:
    """Schedules a non-blocking outbox drain on the running event loop if available."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def _run() -> None:
        db = SessionLocal()
        try:
            await drain_zoho_outbox(db, batch_size=25)
        except Exception:
            logger.exception("Failed triggering immediate Zoho outbox drain")
        finally:
            db.close()

    loop.create_task(_run())


def _get_or_create_inventory_item(
    db: Session,
    product_id: int,
    variant_id: Optional[int],
    warehouse_location: str,
    initial_qty: int = 0,
) -> models.InventoryItem:
    q = db.query(models.InventoryItem).filter(
        models.InventoryItem.product_id == product_id,
        models.InventoryItem.variant_id == variant_id,
        models.InventoryItem.warehouse_location == warehouse_location,
    )
    if db.bind and db.bind.dialect.name != "sqlite":
        q = q.with_for_update()
    inv = q.first()
    if not inv:
        inv = models.InventoryItem(
            product_id=product_id,
            variant_id=variant_id,
            warehouse_location=warehouse_location,
            quantity=initial_qty,
            reserved_quantity=0,
            damaged_quantity=0,
        )
        db.add(inv)
        db.flush()
    return inv


@router.get("/")
def get_inventory_overview(
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:read")),
):
    variants = db.query(models.ProductVariant).all()
    report = []
    for v in variants:
        inv = (
            db.query(models.InventoryItem)
            .filter(models.InventoryItem.variant_id == v.id)
            .first()
        )
        prod = db.query(models.Product).filter(models.Product.id == v.product_id).first()
        report.append(
            {
                "variant_id": v.id,
                "product_id": v.product_id,
                "product_title": prod.title if prod else "Unknown",
                "sku": v.sku,
                "wood_type": v.wood_type,
                "wood_finish": v.wood_finish,
                "price": float(v.price) if v.price is not None else None,
                "stock_quantity": v.stock_quantity,
                "min_stock_threshold": v.min_stock_threshold,
                "warehouse_location": (
                    inv.warehouse_location if inv else "Virugambakkam Showroom"
                ),
                "damaged_quantity": inv.damaged_quantity if inv else 0,
                "is_low_stock": v.stock_quantity <= v.min_stock_threshold,
                "is_out_of_stock": v.stock_quantity == 0,
            }
        )
    return report


@router.post("/adjust", status_code=status.HTTP_200_OK)
def adjust_stock(
    adjustment: StockAdjustmentSchema,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:write")),
):
    if adjustment.quantity < 0 or (
        adjustment.transaction_type != "ADJUSTMENT" and adjustment.quantity == 0
    ):
        raise HTTPException(status_code=400, detail="Invalid adjustment quantity")

    product = (
        db.query(models.Product)
        .filter(models.Product.id == adjustment.product_id)
        .first()
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    variant = None
    if adjustment.variant_id is not None:
        vq = db.query(models.ProductVariant).filter(
            models.ProductVariant.id == adjustment.variant_id,
            models.ProductVariant.product_id == product.id,
        )
        if db.bind and db.bind.dialect.name != "sqlite":
            vq = vq.with_for_update()
        variant = vq.first()
        if not variant:
            raise HTTPException(status_code=404, detail="Product variant not found")

    previous_stock = variant.stock_quantity if variant else None
    inv = _get_or_create_inventory_item(
        db=db,
        product_id=product.id,
        variant_id=variant.id if variant else None,
        warehouse_location=adjustment.warehouse_location,
        initial_qty=variant.stock_quantity if variant else 0,
    )

    if variant:
        if adjustment.transaction_type in ("INWARD", "RETURN"):
            variant.stock_quantity += adjustment.quantity
            inv.quantity += adjustment.quantity
        elif adjustment.transaction_type == "OUTWARD":
            if variant.stock_quantity < adjustment.quantity:
                raise HTTPException(
                    status_code=400,
                    detail="Insufficient stock for outward transaction",
                )
            variant.stock_quantity -= adjustment.quantity
            inv.quantity = max(0, inv.quantity - adjustment.quantity)
        elif adjustment.transaction_type == "DAMAGED":
            if variant.stock_quantity < adjustment.quantity:
                raise HTTPException(
                    status_code=400,
                    detail="Insufficient stock for damage transaction",
                )
            variant.stock_quantity -= adjustment.quantity
            inv.quantity = max(0, inv.quantity - adjustment.quantity)
            inv.damaged_quantity = (inv.damaged_quantity or 0) + adjustment.quantity
        elif adjustment.transaction_type == "ADJUSTMENT":
            variant.stock_quantity = adjustment.quantity
            inv.quantity = adjustment.quantity

        product.in_stock = variant.stock_quantity > 0

    now = datetime.datetime.utcnow()
    txn = models.InventoryTransaction(
        product_id=adjustment.product_id,
        variant_id=adjustment.variant_id,
        transaction_type=adjustment.transaction_type,
        quantity=adjustment.quantity,
        reference_id=adjustment.reference_id,
        notes=adjustment.notes,
        created_at=now,
    )
    db.add(txn)
    db.flush()

    enqueue_zoho_event(
        db,
        event_type="stock.adjusted",
        entity_type="inventory_transaction",
        entity_id=txn.id,
        payload={
            "transaction_id": txn.id,
            "product_id": product.id,
            "zoho_item_id": product.zoho_item_id,
            "variant_id": variant.id if variant else None,
            "sku": variant.sku if variant else product.product_code,
            "transaction_type": adjustment.transaction_type,
            "quantity": adjustment.quantity,
            "previous_stock": previous_stock,
            "new_stock": variant.stock_quantity if variant else None,
            "reference_id": adjustment.reference_id,
            "notes": adjustment.notes,
        },
    )

    db.commit()
    _trigger_outbox_drain_soon()

    return {
        "status": "success",
        "message": "Stock adjusted successfully",
        "new_stock": variant.stock_quantity if variant else None,
    }


@router.get("/transactions")
def get_inventory_transactions(
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:read")),
):
    return (
        db.query(models.InventoryTransaction)
        .order_by(models.InventoryTransaction.created_at.desc())
        .limit(100)
        .all()
    )


@router.post("/zoho/sync-items")
async def admin_sync_zoho_items(
    req: ZohoItemSyncRequest,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:write")),
):
    """Admin-triggered Zoho Books item/stock pull (never called on customer traffic)."""
    summary = await sync_inventory_to_db(db, create_missing=req.create_missing)
    return {"status": "success", "summary": summary}


@router.post("/zoho/sync-images")
async def admin_sync_zoho_images(
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:write")),
):
    """Synchronize Zoho product images and existing linked items without creating new rows."""
    summary = await sync_inventory_to_db(db, create_missing=False)
    return {
        "status": "success",
        "summary": summary,
    }


@router.get("/zoho/outbox")
def get_zoho_outbox_status(
    limit: int = 50,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:read")),
):
    safe_limit = max(1, min(limit, 200))
    events = (
        db.query(models.ZohoOutboxEvent)
        .order_by(models.ZohoOutboxEvent.id.desc())
        .limit(safe_limit)
        .all()
    )
    return [
        {
            "id": ev.id,
            "event_type": ev.event_type,
            "entity_type": ev.entity_type,
            "entity_id": ev.entity_id,
            "status": ev.status,
            "attempts": ev.attempts,
            "max_attempts": ev.max_attempts,
            "next_retry_at": ev.next_retry_at,
            "last_error": ev.last_error,
            "created_at": ev.created_at,
            "processed_at": ev.processed_at,
        }
        for ev in events
    ]


@router.post("/zoho/outbox/retry")
async def retry_failed_zoho_outbox(
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("inventory:write")),
):
    now = datetime.datetime.utcnow()
    failed_events = (
        db.query(models.ZohoOutboxEvent)
        .filter(models.ZohoOutboxEvent.status == "failed")
        .all()
    )
    for ev in failed_events:
        ev.status = "pending"
        ev.attempts = 0
        ev.next_retry_at = now
        ev.last_error = None
    db.commit()

    result = await drain_zoho_outbox(db, batch_size=25)
    return {
        "status": "success",
        "requeued": len(failed_events),
        "drain_result": result,
    }
