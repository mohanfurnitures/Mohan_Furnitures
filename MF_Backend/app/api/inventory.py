from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import datetime

from app.db.database import get_db
from app.db import models
from app.auth import require_admin_auth

router = APIRouter(prefix="/api/inventory", tags=["Inventory Management"])

class StockAdjustmentSchema(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    transaction_type: str  # INWARD, OUTWARD, ADJUSTMENT, RETURN, DAMAGED
    quantity: int
    reference_id: Optional[str] = None
    notes: Optional[str] = None

@router.get("/")
def get_inventory_overview(db: Session = Depends(get_db), admin: str = Depends(require_admin_auth)):
    items = db.query(models.InventoryItem).all()
    variants = db.query(models.ProductVariant).all()
    
    # Compile comprehensive inventory report combining product variants and inventory records
    report = []
    for v in variants:
        inv = db.query(models.InventoryItem).filter(models.InventoryItem.variant_id == v.id).first()
        prod = db.query(models.Product).filter(models.Product.id == v.product_id).first()
        report.append({
            "variant_id": v.id,
            "product_id": v.product_id,
            "product_title": prod.title if prod else "Unknown",
            "sku": v.sku,
            "wood_type": v.wood_type,
            "wood_finish": v.wood_finish,
            "price": v.price,
            "stock_quantity": v.stock_quantity,
            "min_stock_threshold": v.min_stock_threshold,
            "warehouse_location": inv.warehouse_location if inv else "Virugambakkam Showroom",
            "damaged_quantity": inv.damaged_quantity if inv else 0,
            "is_low_stock": v.stock_quantity <= v.min_stock_threshold,
            "is_out_of_stock": v.stock_quantity == 0
        })
    return report

@router.post("/adjust", status_code=status.HTTP_200_OK)
def adjust_stock(
    adjustment: StockAdjustmentSchema,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin_auth)
):
    variant = None
    if adjustment.variant_id:
        variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == adjustment.variant_id).first()
        if not variant:
            raise HTTPException(status_code=404, detail="Product variant not found")
    
    product = db.query(models.Product).filter(models.Product.id == adjustment.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    # Update variant stock quantity based on transaction type
    if variant:
        if adjustment.transaction_type in ["INWARD", "RETURN"]:
            variant.stock_quantity += adjustment.quantity
        elif adjustment.transaction_type in ["OUTWARD", "DAMAGED"]:
            if variant.stock_quantity < adjustment.quantity:
                raise HTTPException(status_code=400, detail="Insufficient stock for outward/damage transaction")
            variant.stock_quantity -= adjustment.quantity
        elif adjustment.transaction_type == "ADJUSTMENT":
            variant.stock_quantity = adjustment.quantity

    # Record immutable inventory transaction log
    txn = models.InventoryTransaction(
        product_id=adjustment.product_id,
        variant_id=adjustment.variant_id,
        transaction_type=adjustment.transaction_type,
        quantity=adjustment.quantity,
        reference_id=adjustment.reference_id,
        notes=adjustment.notes,
        created_at=datetime.datetime.utcnow()
    )
    db.add(txn)
    db.commit()

    return {"status": "success", "message": "Stock adjusted successfully", "new_stock": variant.stock_quantity if variant else None}

@router.get("/transactions")
def get_inventory_transactions(db: Session = Depends(get_db), admin: str = Depends(require_admin_auth)):
    return db.query(models.InventoryTransaction).order_by(models.InventoryTransaction.created_at.desc()).limit(100).all()