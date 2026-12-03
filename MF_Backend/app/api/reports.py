from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
import datetime
import os
import csv
import io

from app.db.database import get_db
from app.db import models
from app.auth import require_permission

router = APIRouter(prefix="/api/reports", tags=["Sales Analytics & Reports"])

INVOICE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "invoices")
os.makedirs(INVOICE_DIR, exist_ok=True)

@router.get("/analytics")
def get_sales_analytics(db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("reports:read"))):
    orders = db.query(models.Order).all()
    total_revenue = sum(o.total_amount for o in orders if o.status in ["Paid", "Processing", "Shipped", "Delivered"])
    total_orders = len(orders)
    pending_orders = sum(1 for o in orders if o.status == "Pending")
    completed_orders = sum(1 for o in orders if o.status == "Delivered")
    
    # Category-wise sales breakdown
    category_sales = {}
    for o in orders:
        if o.status in ["Paid", "Processing", "Shipped", "Delivered"]:
            for item in o.items:
                prod = db.query(models.Product).filter(models.Product.id == item.product_id).first()
                cat = prod.category if prod else "General"
                category_sales[cat] = category_sales.get(cat, 0.0) + (item.quantity * item.unit_price)

    return {
        "total_revenue": total_revenue,
        "total_orders": total_orders,
        "pending_orders": pending_orders,
        "completed_orders": completed_orders,
        "category_sales": category_sales,
        "completion_rate": (completed_orders / total_orders * 100) if total_orders > 0 else 0.0
    }

@router.get("/export/csv")
def export_sales_csv(db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("reports:read"))):
    orders = db.query(models.Order).all()
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Order Reference", "Customer Name", "Phone", "Status", "Total Amount (INR)", "Shipping Address", "Date"])
    
    for o in orders:
        writer.writerow([
            o.order_reference,
            o.customer.name if o.customer else "Walk-in",
            o.customer.phone if o.customer else "",
            o.status,
            o.total_amount,
            o.shipping_address,
            o.created_at.strftime("%Y-%m-%d %H:%M")
        ])
    
    output.seek(0)
    file_path = os.path.join(INVOICE_DIR, "sales_export.csv")
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(output.getvalue())

    return FileResponse(file_path, media_type="text/csv", filename="mohan_furnitures_sales_report.csv")

@router.get("/invoice/{order_id}")
def generate_order_invoice(order_id: int, db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("reports:read"))):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    invoice_number = f"INV-{order.order_reference}"
    invoice_file_name = f"{invoice_number}.txt"  # Clean text/HTML-based printable invoice
    file_path = os.path.join(INVOICE_DIR, invoice_file_name)

    invoice_content = f"""
==================================================
           MOHAN FURNITURES SHOWROOM
       Virugambakkam, Chennai - 600092
==================================================
TAX INVOICE / CASH MEMO
Invoice No : {invoice_number}
Date       : {order.created_at.strftime('%d-%m-%Y %H:%M')}
Order Ref  : {order.order_reference}
Status     : {order.status}

--------------------------------------------------
CUSTOMER DETAILS:
Name       : {order.customer.name if order.customer else 'Walk-in Guest'}
Phone      : {order.customer.phone if order.customer else 'N/A'}
Address    : {order.shipping_address}
--------------------------------------------------
ORDER ITEMS:
"""
    for idx, item in enumerate(order.items, 1):
        prod = db.query(models.Product).filter(models.Product.id == item.product_id).first()
        title = prod.title if prod else "Furniture Item"
        invoice_content += f"{idx}. {title} (Qty: {item.quantity}) - ₹{item.unit_price * item.quantity:,.0f}\n"

    invoice_content += f"""
--------------------------------------------------
TOTAL AMOUNT: ₹{order.total_amount:,.0f}
--------------------------------------------------
Thank you for shopping with Mohan Furnitures!
70+ years of teak craftsmanship in Chennai.
==================================================
"""

    with open(file_path, "w", encoding="utf-8") as f:
        f.write(invoice_content)

    return FileResponse(file_path, media_type="text/plain", filename=f"{invoice_number}.txt")