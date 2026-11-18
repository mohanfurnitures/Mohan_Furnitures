from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import datetime

from app.db.database import get_db
from app.db import models
from app.auth import require_admin_auth
from app.payments import create_razorpay_order, verify_razorpay_signature

router = APIRouter(prefix="/api/orders", tags=["Order Management"])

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

@router.post("/checkout/initiate")
def initiate_order_checkout(payload: CheckoutCreateSchema, db: Session = Depends(get_db)):
    # Calculate total amount
    total_amount = sum(item.quantity * item.unit_price for item in payload.items)
    if total_amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    # Verify stock availability across items/variants before initiating payment
    for item in payload.items:
        if item.variant_id:
            variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == item.variant_id).first()
            if not variant or variant.stock_quantity < item.quantity:
                raise HTTPException(status_code=400, detail=f"Insufficient stock for variant SKU: {variant.sku if variant else item.variant_id}")
        else:
            product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail="Product not found")

    # Find or create customer
    customer = db.query(models.Customer).filter(models.Customer.phone == payload.customer_phone).first()
    if not customer:
        customer = models.Customer(
            name=payload.customer_name,
            phone=payload.customer_phone,
            email=payload.customer_email,
            address=payload.shipping_address
        )
        db.add(customer)
        db.commit()
        db.refresh(customer)

    # Generate unique order reference
    order_ref = f"MF-ORD-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{int(datetime.datetime.utcnow().timestamp())}"

    # Create persistent Order in Pending state
    new_order = models.Order(
        order_reference=order_ref,
        customer_id=customer.id,
        status="Pending",
        total_amount=total_amount,
        shipping_address=payload.shipping_address
    )
    db.add(new_order)
    db.commit()
    db.refresh(new_order)

    # Add order items
    for item in payload.items:
        order_item = models.OrderItem(
            order_id=new_order.id,
            product_id=item.product_id,
            variant_id=item.variant_id,
            quantity=item.quantity,
            unit_price=item.unit_price
        )
        db.add(order_item)
    db.commit()

    # Create Razorpay Order
    rzp_order = create_razorpay_order(total_amount)

    # Create Payment placeholder record
    payment_record = models.Payment(
        order_id=new_order.id,
        razorpay_order_id=rzp_order["id"],
        amount=total_amount,
        status="Created"
    )
    db.add(payment_record)
    db.commit()

    return {
        "order_reference": order_ref,
        "razorpay_order_id": rzp_order["id"],
        "amount": rzp_order["amount"],
        "currency": rzp_order["currency"],
        "key_id": rzp_order.get("key_id", "rzp_test_TyrULzoHNnKJrD")
    }

@router.post("/checkout/verify")
def verify_and_fulfill_payment(payload: PaymentVerificationSchema, db: Session = Depends(get_db)):
    # 1. Verify Razorpay cryptographic signature
    verify_razorpay_signature(payload.razorpay_order_id, payload.razorpay_payment_id, payload.razorpay_signature)

    # 2. Retrieve payment record & safeguard against duplicate verification
    payment = db.query(models.Payment).filter(models.Payment.razorpay_order_id == payload.razorpay_order_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")
    
    if payment.status == "Captured":
        return {"status": "success", "message": "Payment already verified and order fulfilled."}

    order = db.query(models.Order).filter(models.Order.id == payment.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Associated order not found")

    # 3. Update payment & order status
    payment.status = "Captured"
    payment.razorpay_payment_id = payload.razorpay_payment_id
    payment.razorpay_signature = payload.razorpay_signature
    order.status = "Paid"

    # 4. Transactional stock reduction & inventory audit logging
    for item in order.items:
        if item.variant_id:
            variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == item.variant_id).first()
            if variant:
                if variant.stock_quantity < item.quantity:
                    raise HTTPException(status_code=400, detail=f"Overselling prevention triggered for SKU {variant.sku}")
                variant.stock_quantity -= item.quantity
        
        # Log inventory outward transaction
        txn = models.InventoryTransaction(
            product_id=item.product_id,
            variant_id=item.variant_id,
            transaction_type="OUTWARD",
            quantity=item.quantity,
            reference_id=order.order_reference,
            notes=f"Fulfilled via paid order {order.order_reference}"
        )
        db.add(txn)

    # Update customer total purchase value
    if order.customer:
        order.customer.total_purchase_value += order.total_amount

    db.commit()

    return {"status": "success", "message": "Payment verified, stock updated, and order marked as Paid!", "order_reference": order.order_reference}

@router.get("/")
def get_all_orders(db: Session = Depends(get_db), admin: str = Depends(require_admin_auth)):
    orders = db.query(models.Order).order_by(models.Order.created_at.desc()).all()
    result = []
    for o in orders:
        result.append({
            "id": o.id,
            "order_reference": o.order_reference,
            "customer_name": o.customer.name if o.customer else "Walk-in Guest",
            "customer_phone": o.customer.phone if o.customer else "",
            "status": o.status,
            "total_amount": o.total_amount,
            "shipping_address": o.shipping_address,
            "created_at": o.created_at,
            "items_count": len(o.items)
        })
    return result

@router.put("/{order_id}/status")
def update_order_status(order_id: int, status_update: dict, db: Session = Depends(get_db), admin: str = Depends(require_admin_auth)):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    
    new_status = status_update.get("status")
    allowed_statuses = ["Pending", "Payment Processing", "Paid", "Processing", "Shipped", "Delivered", "Cancelled", "Refunded"]
    if new_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid order status")
    
    order.status = new_status
    db.commit()
    return {"status": "success", "order_reference": order.order_reference, "new_status": order.status}