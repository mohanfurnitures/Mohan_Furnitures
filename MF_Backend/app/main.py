import logging
import os
import shutil
import uuid
from typing import Any, Dict, List, Optional

import requests
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.auth import (
    ADMIN_PASSWORD_HASH,
    ADMIN_USERNAME,
    Token,
    create_access_token,
    require_admin_auth,
    verify_password,
)
from app.db import models
from app.db.database import engine, get_db
from app.payments import RAZORPAY_KEY_ID, create_razorpay_order, verify_razorpay_signature
from app.zoho_auth import get_valid_access_token

# ERP Routers
from app.api.customers import router as customers_router
from app.api.inventory import router as inventory_router
from app.api.orders import router as orders_router
from app.api.reports import router as reports_router
from app.api.variants import router as variants_router
from app.api.visitor import router as visitor_router

# Directories and Configuration
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(os.path.dirname(BASE_DIR), "static")
UPLOAD_DIR = os.path.join(STATIC_DIR, "uploads")

os.makedirs(STATIC_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".avif"}
ZOHO_BOOKS_BASE_URL = os.getenv("ZOHO_BOOKS_BASE_URL", "https://www.zohoapis.in/books/v3")
ZOHO_ORGANIZATION_ID = os.getenv("ZOHO_ORGANIZATION_ID", "")
ZOHO_DEFAULT_CUSTOMER_ID = os.getenv("ZOHO_DEFAULT_CUSTOMER_ID", "")


def remove_uploaded_files(file_paths: List[str]):
    for path in file_paths:
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception as e:
            logging.error(f"Failed to remove file {path}: {e}")


def create_zoho_invoice_for_order(
    db: Session,
    order_id: str,
    payment_id: str,
    customer_info: Optional[Dict[str, Any]] = None,
    items: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Creates a draft/sent invoice in Zoho Books (.in) after Razorpay verification.
    Matches items via zoho_item_id when available, falling back to product_code/SKU lookup.
    """
    if not ZOHO_ORGANIZATION_ID:
        logging.warning("ZOHO_ORGANIZATION_ID not set; skipping Zoho Books invoice creation.")
        return None

    access_token = get_valid_access_token()
    line_items = []

    for item in items or []:
        qty = max(int(item.get("quantity", 1) or 1), 1)
        rate = float(item.get("price", 0) or 0)
        product_id = item.get("id")
        db_product = (
            db.query(models.Product).filter(models.Product.id == product_id).first()
            if product_id
            else None
        )

        zoho_item_id = getattr(db_product, "zoho_item_id", None) if db_product else None
        sku = (
            item.get("product_code")
            or item.get("sku")
            or (db_product.product_code if db_product else None)
        )
        title = (
            item.get("title")
            or item.get("name")
            or (db_product.title if db_product else "Furniture Item")
        )

        line_entry: Dict[str, Any] = {
            "name": title,
            "quantity": qty,
            "rate": rate,
        }
        if zoho_item_id:
            line_entry["item_id"] = str(zoho_item_id)
        if sku:
            line_entry["sku"] = str(sku)
        line_items.append(line_entry)

    if not line_items:
        logging.info(f"No line items supplied for Razorpay order {order_id}; skipping Zoho invoice.")
        return None

    customer_name = (customer_info or {}).get("name") or "Walk-in Storefront Customer"
    customer_phone = (customer_info or {}).get("phone") or ""
    customer_address = (customer_info or {}).get("address") or ""

    payload: Dict[str, Any] = {
        "line_items": line_items,
        "notes": (
            f"Razorpay Order: {order_id} | Payment: {payment_id} | "
            f"Customer: {customer_name} ({customer_phone}) | Address: {customer_address}"
        ),
    }
    if ZOHO_DEFAULT_CUSTOMER_ID:
        payload["customer_id"] = ZOHO_DEFAULT_CUSTOMER_ID

    resp = requests.post(
        f"{ZOHO_BOOKS_BASE_URL}/invoices",
        params={"organization_id": ZOHO_ORGANIZATION_ID},
        headers={
            "Authorization": f"Zoho-oauthtoken {access_token}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=20,
    )
    resp.raise_for_status()
    return resp.json().get("invoice")


# Create database tables
models.Base.metadata.create_all(bind=engine)

# CREATE THE FASTAPI APP INSTANCE
app = FastAPI(title="Mohan Furnitures API")

# Add CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Static Files (Once)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Register all ERP routers
app.include_router(variants_router)
app.include_router(inventory_router)
app.include_router(orders_router)
app.include_router(customers_router)
app.include_router(visitor_router)
app.include_router(reports_router)


class AdminProductUpdateSchema(BaseModel):
    title: Optional[str] = None
    product_code: Optional[str] = None
    category: Optional[str] = None
    price: Optional[float] = None
    description: Optional[str] = None
    in_stock: Optional[bool] = None
    hidden: Optional[bool] = None
    image_url: Optional[str] = None
    view_images: Optional[List[str]] = None
    open_door_image: Optional[str] = None


# Routes
@app.post("/api/auth/token", response_model=Token)
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    if form_data.username != ADMIN_USERNAME or not verify_password(form_data.password, ADMIN_PASSWORD_HASH):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect admin username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(data={"sub": form_data.username})
    return {"access_token": access_token, "token_type": "bearer"}


@app.post("/api/upload")
async def upload_image(file: UploadFile = File(...)):
    file_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    return {"image_url": f"/static/uploads/{file.filename}"}


@app.get("/api/admin/products")
def admin_list_products(
    include_hidden: bool = True,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin_auth),
):
    query = (
        db.query(models.Product)
        .options(selectinload(models.Product.variants))
        .order_by(models.Product.id.desc())
    )
    if not include_hidden and hasattr(models.Product, "hidden"):
        query = query.filter(models.Product.hidden.is_(False))
    return query.all()


@app.patch("/api/admin/products/{product_id}")
@app.put("/api/admin/products/{product_id}")
def admin_update_product(
    product_id: int,
    payload: AdminProductUpdateSchema,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin_auth),
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if field == "hidden" and not hasattr(product, "hidden"):
            continue
        setattr(product, field, value)

    if "view_images" in updates and updates["view_images"] and "image_url" not in updates:
        if not product.image_url or product.image_url not in updates["view_images"]:
            product.image_url = updates["view_images"][0]

    db.commit()
    db.refresh(product)
    return product


@app.get("/api/products")
def get_products(db: Session = Depends(get_db)):
    query = (
        db.query(models.Product)
        .options(selectinload(models.Product.variants))
    )
    if hasattr(models.Product, "hidden"):
        query = query.filter(models.Product.hidden.is_(False))
    products = query.all()
    return [
        {
            "id": product.id,
            "product_code": product.product_code,
            "title": product.title,
            "name": product.title,
            "category": product.category,
            "price": product.price,
            "description": product.description,
            "image_url": product.image_url,
            "in_stock": product.in_stock,
            "view_images": product.view_images,
            "open_door_image": product.open_door_image,
            "variants": [
                {
                    "id": variant.id,
                    "sku": variant.sku,
                    "wood_type": variant.wood_type,
                    "wood_finish": variant.wood_finish,
                    "colour": variant.colour,
                    "dimensions": variant.dimensions,
                    "price": variant.price,
                    "stock_quantity": variant.stock_quantity,
                    "variant_images": variant.variant_images,
                }
                for variant in product.variants
            ],
        }
        for product in products
    ]


@app.post("/api/products")
def create_product(
    category: str = Form(...),
    price: float = Form(...),
    images: List[UploadFile] = File([]),
    open_door_image: Optional[UploadFile] = File(None),
    sku: Optional[str] = Form(None),
    name: Optional[str] = Form(None),
    product_code: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    description: Optional[str] = Form(""),
    in_stock: bool = Form(True),
    db: Session = Depends(get_db),
):
    product_title = name if name is not None else title
    if not product_title or not product_title.strip():
        raise HTTPException(status_code=422, detail="Product name is required.")

    product_code_value = sku if sku is not None else product_code
    product_code_value = product_code_value.strip() if product_code_value else None
    image_files = [image for image in images if image.filename]

    extensions = []
    for image in image_files:
        extension = os.path.splitext(os.path.basename(image.filename or ""))[1].lower() or ".jpeg"
        if extension not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Unsupported image type: {extension}")
        extensions.append(extension)

    saved_file_paths = []
    saved_image_paths = []
    saved_open_door_image = None
    try:
        for image, extension in zip(image_files, extensions):
            unique_name = f"{uuid.uuid4().hex}{extension}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(image.file, buffer)
            saved_image_paths.append(f"/static/uploads/{unique_name}")
        if open_door_image and open_door_image.filename:
            ext = os.path.splitext(os.path.basename(open_door_image.filename))[1].lower() or ".jpeg"
            unique_name = f"open_{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(open_door_image.file, buffer)
            saved_open_door_image = f"/static/uploads/{unique_name}"
    except OSError as error:
        remove_uploaded_files(saved_file_paths)
        raise HTTPException(status_code=500, detail="Failed to save product images.") from error

    new_prod = models.Product(
        product_code=product_code_value or None,
        title=product_title.strip(),
        category=category,
        price=price,
        description=description or "",
        image_url=saved_image_paths[0] if saved_image_paths else None,
        view_images=saved_image_paths,
        open_door_image=saved_open_door_image,
        in_stock=in_stock,
    )
    try:
        db.add(new_prod)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        remove_uploaded_files(saved_file_paths)
        raise
    db.refresh(new_prod)
    return new_prod


@app.put("/api/products/{product_id}")
def update_product(
    product_id: int,
    category: str = Form(...),
    price: float = Form(...),
    images: List[UploadFile] = File([]),
    open_door_image: Optional[UploadFile] = File(None),
    sku: Optional[str] = Form(None),
    name: Optional[str] = Form(None),
    product_code: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    description: Optional[str] = Form(""),
    db: Session = Depends(get_db),
):
    db_product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")

    product_title = name if name is not None else title
    if product_title:
        db_product.title = product_title.strip()

    db_product.category = category
    db_product.price = price
    db_product.description = description or ""

    if sku or product_code:
        db_product.product_code = (sku or product_code).strip()

    image_files = [image for image in images if image.filename]
    if image_files:
        saved_image_paths = []
        for image in image_files:
            extension = os.path.splitext(os.path.basename(image.filename or ""))[1].lower() or ".jpeg"
            unique_name = f"{uuid.uuid4().hex}{extension}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(image.file, buffer)
            saved_image_paths.append(f"/static/uploads/{unique_name}")

        db_product.view_images = saved_image_paths
        db_product.image_url = saved_image_paths[0]

    if open_door_image and open_door_image.filename:
        ext = os.path.splitext(os.path.basename(open_door_image.filename))[1].lower() or ".jpeg"
        unique_name = f"open_{uuid.uuid4().hex}{ext}"
        file_path = os.path.join(UPLOAD_DIR, unique_name)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(open_door_image.file, buffer)
        db_product.open_door_image = f"/static/uploads/{unique_name}"

    db.commit()
    db.refresh(db_product)
    return db_product


@app.delete("/api/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    prod = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(prod)
    db.commit()
    return {"message": "Product deleted successfully"}


@app.post("/api/checkout/create-order")
def initialize_checkout(order_data: dict):
    total_amount = order_data.get("amount")
    if not total_amount or total_amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    razorpay_order = create_razorpay_order(total_amount)
    return {
        "razorpay_order_id": razorpay_order["id"],
        "amount": razorpay_order["amount"],
        "currency": razorpay_order["currency"],
        "key_id": RAZORPAY_KEY_ID,
    }

@app.post("/api/checkout/verify-payment")
def verify_payment(payload: dict):
    order_id = payload.get("razorpay_order_id")
    payment_id = payload.get("razorpay_payment_id")
    signature = payload.get("razorpay_signature")
    verify_razorpay_signature(order_id, payment_id, signature)
    return {
        "status": "success",
        "message": "Payment verified and order placed successfully!",
        "razorpay_order_id": order_id,
        "razorpay_payment_id": payment_id,
    }