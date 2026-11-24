import datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import require_admin_auth
from app.db import models
from app.db.database import get_db
from app.payments import RAZORPAY_KEY_ID, create_razorpay_order, verify_razorpay_signature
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


class CheckoutItemSchema(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    quantity: int
    unit_price: float


class CheckoutCreateSchema(BaseModel):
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


@router.post("/checkout/initiate")
def initiate_order_checkout(payload: CheckoutCreateSchema, db: Session = Depends(get_db)):
    total_amount = sum(item.quantity * item.unit_price for item in payload.items)
    if not payload.items or total_amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid checkout amount or empty cart")

    for item in payload.items:
        if item.quantity <= 0:
            raise HTTPException(status_code=400, detail="Item quantity must be greater than zero")

        product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
        if product.in_stock is False:
            raise HTTPException(status_code=400, detail=f"{product.title} is currently out of stock")

        if item.variant_id:
            variant = (
                db.query(models.ProductVariant)
                .filter(models.ProductVariant.id == item.variant_id)
                .first()
            )
            if not variant or variant.stock_quantity < item.quantity:
                sku_label = variant.sku if variant else item.variant_id
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for variant SKU: {sku_label}",
                )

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
        customer_id=customer.id,
        status="Pending",
        total_amount=total_amount,
        shipping_address=payload.shipping_address,
    )
    db.add(new_order)
    db.flush()

    for item in payload.items:
        order_item = models.OrderItem(
            order_id=new_order.id,
            product_id=item.product_id,
            variant_id=item.variant_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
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
        "key_id": RAZORPAY_KEY_ID,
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
            variant = (
                db.query(models.ProductVariant)
                .filter(models.ProductVariant.id == item.variant_id)
                .first()
            )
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
        order.customer.total_purchase_value = (order.customer.total_purchase_value or 0.0) + order.total_amount

    enqueue_zoho_event(
        db,
        event_type="order.paid",
        entity_type="order",
        entity_id=order.id,
        payload={
            "order_reference": order.order_reference,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount": order.total_amount,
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
            "total_amount": o.total_amount,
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
    admin: str = Depends(require_admin_auth),
):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    previous_status = order.status
    new_status = status_update.status
    order.status = new_status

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