import datetime
import hashlib
import json
from decimal import Decimal
from typing import List, Literal, Optional

import json as _json
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth import require_admin_auth, require_permission
from app.db import models
from app.db.database import get_db
from app.payments import create_razorpay_order, get_razorpay_key_id, verify_razorpay_signature, verify_razorpay_webhook_signature
from app.services.zoho_outbox import enqueue_zoho_event

router = APIRouter(prefix="/api/orders", tags=["Order Management"])

OrderStatusType = Literal[
    "Pending",
    "Payment Processing",
    "Paid",
    "Processing",
    "Shipped",
    "Delivered",
    "Cancelled",
    "Refunded",
]

Q2 = Decimal("0.01")


def _money(val: Decimal | float | int) -> Decimal:
    return Decimal(str(val)).quantize(Q2)


class CheckoutItemSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")
    product_id: int
    variant_id: Optional[int] = None
    quantity: int = Field(gt=0)


class CheckoutCreateSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")
    customer_name: str
    customer_phone: str
    customer_email: Optional[str] = None
    shipping_address: str
    items: List[CheckoutItemSchema]


class PaymentVerificationSchema(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class OrderStatusUpdateSchema(BaseModel):
    status: OrderStatusType


def _compute_authoritative_items(db: Session, items: List[CheckoutItemSchema]):
    if not items:
        raise HTTPException(status_code=400, detail="Cart cannot be empty")

    computed = []
    subtotal = Decimal("0.00")

    for item in items:
        product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
        if product.in_stock is False or product.hidden is True:
            raise HTTPException(status_code=400, detail=f"{product.title} is currently unavailable")

        variant = None
        if item.variant_id is not None:
            q = db.query(models.ProductVariant).filter(
                models.ProductVariant.id == item.variant_id,
                models.ProductVariant.product_id == product.id,
            )
            if db.bind and db.bind.dialect.name != "sqlite":
                q = q.with_for_update()
            variant = q.first()
            if not variant:
                raise HTTPException(
                    status_code=400,
                    detail=f"Variant {item.variant_id} does not belong to product {product.id}",
                )
            if variant.stock_quantity < item.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for variant SKU: {variant.sku}",
                )

        authoritative_price = _money(variant.price if variant and variant.price is not None else product.price)
        if authoritative_price <= Decimal("0.00"):
            raise HTTPException(status_code=400, detail=f"Invalid catalog price for product {product.id}")

        line_total = _money(authoritative_price * Decimal(item.quantity))
        subtotal = _money(subtotal + line_total)
        computed.append(
            {
                "product": product,
                "variant": variant,
                "quantity": item.quantity,
                "unit_price": authoritative_price,
                "line_total": line_total,
            }
        )

    return computed, subtotal


@router.post("/checkout/initiate")
def initiate_order_checkout(
    payload: CheckoutCreateSchema,
    db: Session = Depends(get_db),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
):
    request_fingerprint = hashlib.sha256(
        json.dumps(payload.model_dump(), sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()

    if idempotency_key:
        existing_order = (
            db.query(models.Order)
            .filter(models.Order.idempotency_key == idempotency_key)
            .first()
        )
        if existing_order and existing_order.payment:
            rzp_amount_paise = int((_money(existing_order.total_amount) * Decimal("100")))
            return {
                "order_reference": existing_order.order_reference,
                "razorpay_order_id": existing_order.payment.razorpay_order_id,
                "amount": rzp_amount_paise,
                "currency": "INR",
                "key_id": get_razorpay_key_id(),
                "idempotent_replay": True,
            }

    computed_items, total_amount = _compute_authoritative_items(db, payload.items)
    if total_amount <= Decimal("0.00"):
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    customer = (
        db.query(models.Customer)
        .filter(models.Customer.phone == payload.customer_phone)
        .first()
    )
    if not customer:
        customer = models.Customer(
            name=payload.customer_name,
            phone=payload.customer_phone,
            email=payload.customer_email,
            address=payload.shipping_address,
        )
        db.add(customer)
        db.flush()

    now = datetime.datetime.utcnow()
    order_ref = f"MF-ORD-{now.strftime('%Y%m%d')}-{int(now.timestamp())}"

    new_order = models.Order(
        order_reference=order_ref,
        idempotency_key=idempotency_key,
        customer_id=customer.id,
        status="Pending",
        total_amount=total_amount,
        shipping_address=payload.shipping_address,
    )
    db.add(new_order)
    db.flush()

    for entry in computed_items:
        order_item = models.OrderItem(
            order_id=new_order.id,
            product_id=entry["product"].id,
            variant_id=entry["variant"].id if entry["variant"] else None,
            quantity=entry["quantity"],
            unit_price=entry["unit_price"],
        )
        db.add(order_item)

    rzp_order = create_razorpay_order(total_amount, receipt=order_ref)

    payment_record = models.Payment(
        order_id=new_order.id,
        razorpay_order_id=rzp_order["id"],
        amount=total_amount,
        status="Created",
    )
    db.add(payment_record)
    db.commit()

    return {
        "order_reference": order_ref,
        "razorpay_order_id": rzp_order["id"],
        "amount": rzp_order["amount"],
        "currency": rzp_order["currency"],
        "key_id": get_razorpay_key_id(),
        "request_fingerprint": request_fingerprint,
    }


@router.post("/checkout/verify")
def verify_and_fulfill_payment(payload: PaymentVerificationSchema, db: Session = Depends(get_db)):
    verify_razorpay_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    )

    payment = (
        db.query(models.Payment)
        .filter(models.Payment.razorpay_order_id == payload.razorpay_order_id)
        .first()
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.status == "Captured":
        return {"status": "success", "message": "Payment already verified and order fulfilled."}

    order = db.query(models.Order).filter(models.Order.id == payment.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Associated order not found")

    payment.status = "Captured"
    payment.razorpay_payment_id = payload.razorpay_payment_id
    payment.razorpay_signature = payload.razorpay_signature
    order.status = "Paid"

    for item in order.items:
        if item.variant_id:
            q = db.query(models.ProductVariant).filter(models.ProductVariant.id == item.variant_id)
            if db.bind and db.bind.dialect.name != "sqlite":
                q = q.with_for_update()
            variant = q.first()
            if variant:
                if variant.stock_quantity < item.quantity:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Overselling prevention triggered for SKU {variant.sku}",
                    )
                variant.stock_quantity -= item.quantity

        txn = models.InventoryTransaction(
            product_id=item.product_id,
            variant_id=item.variant_id,
            transaction_type="OUTWARD",
            quantity=item.quantity,
            reference_id=order.order_reference,
            notes=f"Fulfilled via paid order {order.order_reference}",
        )
        db.add(txn)

    if order.customer:
        current_total = _money(order.customer.total_purchase_value or Decimal("0.00"))
        order.customer.total_purchase_value = _money(current_total + _money(order.total_amount))

    enqueue_zoho_event(
        db,
        event_type="order.paid",
        entity_type="order",
        entity_id=order.id,
        payload={
            "order_reference": order.order_reference,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount": str(_money(order.total_amount)),
        },
    )

    db.commit()

    return {
        "status": "success",
        "message": "Payment verified, stock updated, and order marked as Paid!",
        "order_reference": order.order_reference,
    }


@router.get("/")
def get_all_orders(db: Session = Depends(get_db), admin: str = Depends(require_admin_auth)):
    orders = db.query(models.Order).order_by(models.Order.created_at.desc()).all()
    return [
        {
            "id": o.id,
            "order_reference": o.order_reference,
            "customer_name": o.customer.name if o.customer else "Walk-in Guest",
            "customer_phone": o.customer.phone if o.customer else "",
            "status": o.status,
            "total_amount": float(_money(o.total_amount)),
            "shipping_address": o.shipping_address,
            "created_at": o.created_at,
            "items_count": len(o.items),
        }
        for o in orders
    ]


@router.put("/{order_id}/status")
def update_order_status(
    order_id: int,
    status_update: OrderStatusUpdateSchema,
    db: Session = Depends(get_db),
    admin_user: models.AdminUser = Depends(require_permission("orders:manage")),
):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    previous_status = order.status
    new_status = status_update.status

    if new_status in ("Cancelled", "Refunded") and new_status != previous_status:
        roles = set(getattr(admin_user, "roles", None) or [])
        perms = set(getattr(admin_user, "permissions", None) or [])
        if "*" not in perms and "super_admin" not in roles:
            raise HTTPException(
                status_code=403,
                detail="Cancellations, returns, and refunds are not permitted under store policy.",
            )

    order.status = new_status

    if previous_status in ("Paid", "Processing", "Shipped", "Delivered") and new_status in ("Cancelled", "Refunded") and previous_status != new_status:
        for item in order.items:
            if item.variant_id:
                variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == item.variant_id).first()
                if variant:
                    variant.stock_quantity += item.quantity
            db.add(
                models.InventoryTransaction(
                    product_id=item.product_id,
                    variant_id=item.variant_id,
                    transaction_type="RETURN",
                    quantity=item.quantity,
                    reference_id=order.order_reference,
                    notes=f"Restored on {new_status} by {admin_user.username}",
                )
            )

    if new_status in ("Cancelled", "Refunded") and previous_status != new_status:
        event_type = "order.cancelled" if new_status == "Cancelled" else "order.refunded"
        enqueue_zoho_event(
            db,
            event_type=event_type,
            entity_type="order",
            entity_id=order.id,
            payload={
                "order_reference": order.order_reference,
                "previous_status": previous_status,
                "new_status": new_status,
            },
        )

    db.commit()
    return {
        "status": "success",
        "order_reference": order.order_reference,
        "new_status": order.status,
    }


def _fulfill_captured_payment(
    db: Session,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: Optional[str] = None,
) -> dict:
    payment = (
        db.query(models.Payment)
        .filter(models.Payment.razorpay_order_id == razorpay_order_id)
        .first()
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.status == "Captured":
        return {"status": "success", "message": "Payment already verified and order fulfilled."}

    order = db.query(models.Order).filter(models.Order.id == payment.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Associated order not found")

    payment.status = "Captured"
    payment.razorpay_payment_id = razorpay_payment_id
    if razorpay_signature:
        payment.razorpay_signature = razorpay_signature
    order.status = "Paid"

    for item in order.items:
        if item.variant_id:
            q = db.query(models.ProductVariant).filter(models.ProductVariant.id == item.variant_id)
            if db.bind and db.bind.dialect.name != "sqlite":
                q = q.with_for_update()
            variant = q.first()
            if variant:
                if variant.stock_quantity < item.quantity:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Overselling prevention triggered for SKU {variant.sku}",
                    )
                variant.stock_quantity -= item.quantity

        db.add(
            models.InventoryTransaction(
                product_id=item.product_id,
                variant_id=item.variant_id,
                transaction_type="OUTWARD",
                quantity=item.quantity,
                reference_id=order.order_reference,
                notes=f"Fulfilled via paid order {order.order_reference}",
            )
        )

    if order.customer:
        current_total = _money(order.customer.total_purchase_value or Decimal("0.00"))
        order.customer.total_purchase_value = _money(current_total + _money(order.total_amount))

    enqueue_zoho_event(
        db,
        event_type="order.paid",
        entity_type="order",
        entity_id=order.id,
        payload={
            "order_reference": order.order_reference,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount": str(_money(order.total_amount)),
        },
    )

    db.commit()
    return {
        "status": "success",
        "message": "Payment verified, stock updated, and order marked as Paid!",
        "order_reference": order.order_reference,
    }


@router.post("/webhooks/razorpay")
async def handle_razorpay_webhook(
    request: Request,
    db: Session = Depends(get_db),
    x_razorpay_signature: Optional[str] = Header(default=None, alias="X-Razorpay-Signature"),
):
    raw_body = await request.body()
    verify_razorpay_webhook_signature(raw_body, x_razorpay_signature or "")

    try:
        event = _json.loads(raw_body.decode("utf-8"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Malformed webhook JSON payload")

    event_name = event.get("event")
    payment_entity = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    rzp_order_id = payment_entity.get("order_id")
    rzp_payment_id = payment_entity.get("id")

    if event_name == "payment.captured" and rzp_order_id and rzp_payment_id:
        return _fulfill_captured_payment(db, rzp_order_id, rzp_payment_id)

    if event_name == "payment.failed" and rzp_order_id:
        payment = db.query(models.Payment).filter(models.Payment.razorpay_order_id == rzp_order_id).first()
        if payment and payment.status not in ("Captured", "Refunded"):
            payment.status = "Failed"
            if rzp_payment_id:
                payment.razorpay_payment_id = rzp_payment_id
            db.commit()
        return {"status": "acknowledged", "event": event_name}

    return {"status": "ignored", "event": event_name}
