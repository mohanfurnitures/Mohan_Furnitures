from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import urllib.parse

from app.db.database import get_db
from app.db import models
from app.auth import require_permission

router = APIRouter(prefix="/api/customers", tags=["Customer Management"])

class CustomerNoteUpdate(BaseModel):
    customer_notes: Optional[str] = None

@router.get("/")
def get_all_customers(db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("customers:read"))):
    customers = db.query(models.Customer).all()
    result = []
    for c in customers:
        orders_list = db.query(models.Order).filter(models.Order.customer_id == c.id).all()
        result.append({
            "id": c.id,
            "name": c.name,
            "email": c.email,
            "phone": c.phone,
            "address": c.address,
            "total_purchase_value": c.total_purchase_value,
            "customer_notes": c.customer_notes,
            "orders_count": len(orders_list),
            "created_at": c.created_at
        })
    return result

@router.get("/{customer_id}/detail")
def get_customer_detail(customer_id: int, db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("customers:read"))):
    customer = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    
    orders = db.query(models.Order).filter(models.Order.customer_id == customer_id).all()
    return {
        "customer": customer,
        "orders": orders
    }

@router.put("/{customer_id}/notes")
def update_customer_notes(customer_id: int, payload: CustomerNoteUpdate, db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("customers:write"))):
    customer = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    
    customer.customer_notes = payload.customer_notes
    db.commit()
    return {"status": "success", "message": "Customer notes updated successfully"}

@router.get("/whatsapp-link/{order_id}")
def generate_whatsapp_confirmation_link(order_id: int, db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("customers:read"))):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    
    customer = order.customer
    phone = customer.phone if customer and customer.phone else ""
    if not phone:
        raise HTTPException(status_code=400, detail="Customer phone number is missing")

    # Clean phone number format for WhatsApp (ensure country code e.g. India +91)
    clean_phone = phone.replace("+", "").replace(" ", "").strip()
    if len(clean_phone) == 10:
        clean_phone = f"91{clean_phone}"

    message = (
        f"Namaste {customer.name}!\n\n"
        f"Thank you for choosing Mohan Furnitures, Virugambakkam Showroom. "
        f"Your order *{order.order_reference}* amounting to ₹{order.total_amount:,.0f} has been confirmed.\n\n"
        f"We will keep you updated on the crafting & shipping status. "
        f"For any queries, reply directly to this chat."
    )

    encoded_msg = urllib.parse.quote(message)
    whatsapp_url = f"https://wa.me/{clean_phone}?text={encoded_msg}"

    return {
        "order_reference": order.order_reference,
        "customer_phone": clean_phone,
        "whatsapp_url": whatsapp_url
    }