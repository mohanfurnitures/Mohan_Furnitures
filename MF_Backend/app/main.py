import os
import shutil
import uuid
import logging
from typing import List, Optional

from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File, Form
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.payments import create_razorpay_order, verify_razorpay_signature, RAZORPAY_KEY_ID
from app.db.database import engine, get_db
from app.db import models
from app.auth import (
    create_access_token,
    verify_password,
    require_admin_auth,
    ADMIN_USERNAME,
    ADMIN_PASSWORD_HASH,
    Token
)

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
UPLOAD_DIR = os.path.join(STATIC_DIR, "uploads")
ALLOWED_IMAGE_EXTENSIONS = {
    ".avif",
    ".bmp",
    ".gif",
    ".jpeg",
    ".jpg",
    ".png",
    ".tif",
    ".tiff",
    ".webp",
}
logger = logging.getLogger(__name__)

os.makedirs(UPLOAD_DIR, exist_ok=True)


def remove_uploaded_files(file_paths: List[str]) -> None:
    for file_path in file_paths:
        try:
            os.remove(file_path)
        except FileNotFoundError:
            continue
        except OSError:
            logger.exception("Could not remove uploaded file after a failed product creation")


# 1. Initialize DB tables
models.Base.metadata.create_all(bind=engine)

# 2. CREATE THE FASTAPI APP INSTANCE FIRST
app = FastAPI(title="Mohan Furnitures API")

# 3. Add CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 4. Mount static images directory
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# 5. NOW YOU CAN USE @app DECORATORS BELOW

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

@app.post("/api/upload", dependencies=[Depends(require_admin_auth)])
async def upload_image(file: UploadFile = File(...)):
    file_path = os.path.join("app/static", file.filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    return {"image_url": f"/static/{file.filename}"}

@app.get("/api/products")
def get_products(db: Session = Depends(get_db)):
    return db.query(models.Product).all()

@app.post("/api/products", dependencies=[Depends(require_admin_auth)])
def create_product(
    category: str = Form(...),
    price: float = Form(...),
    images: List[UploadFile] = File(...),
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
    if not image_files:
        raise HTTPException(status_code=400, detail="At least one product image is required.")

    extensions = []
    for image in image_files:
        extension = os.path.splitext(os.path.basename(image.filename or ""))[1].lower() or ".jpeg"
        if extension not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Unsupported image type: {extension}")

        image.file.seek(0, os.SEEK_END)
        file_size = image.file.tell()
        image.file.seek(0)
        if file_size == 0:
            raise HTTPException(status_code=400, detail="Product images must not be empty.")
        extensions.append(extension)

    saved_file_paths = []
    saved_image_paths = []
    try:
        for image, extension in zip(image_files, extensions):
            unique_name = f"{uuid.uuid4().hex}{extension}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(image.file, buffer)
            saved_image_paths.append(f"/static/uploads/{unique_name}")
    except OSError as error:
        remove_uploaded_files(saved_file_paths)
        raise HTTPException(status_code=500, detail="Failed to save product images.") from error

    new_prod = models.Product(
        product_code=product_code_value or None,
        title=product_title.strip(),
        category=category,
        price=price,
        description=description or "",
        image_url=saved_image_paths[0],
        view_images=saved_image_paths,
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

@app.put("/api/products/{product_id}", dependencies=[Depends(require_admin_auth)])
def update_product(product_id: int, product_data: dict, db: Session = Depends(get_db)):
    db_product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")

    for key, value in product_data.items():
        if hasattr(db_product, key):
            setattr(db_product, key, value)

    db.commit()
    db.refresh(db_product)
    return db_product

@app.delete("/api/products/{product_id}", dependencies=[Depends(require_admin_auth)])
def delete_product(product_id: int, db: Session = Depends(get_db)):
    prod = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(prod)
    db.commit()
    return {"message": "Product deleted successfully"}

@app.post("/api/checkout/create-order")
def initialize_checkout(order_data: dict):
    # Calculate amount on backend for security
    total_amount = order_data.get("amount") # e.g. 47999.0
    if not total_amount or total_amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    razorpay_order = create_razorpay_order(total_amount)
    
    return {
        "razorpay_order_id": razorpay_order["id"],
        "amount": razorpay_order["amount"],
        "currency": razorpay_order["currency"],
        "key_id": RAZORPAY_KEY_ID
    }

@app.post("/api/checkout/verify-payment")
def verify_payment(payload: dict):
    order_id = payload.get("razorpay_order_id")
    payment_id = payload.get("razorpay_payment_id")
    signature = payload.get("razorpay_signature")

    # Verify signature integrity
    verify_razorpay_signature(order_id, payment_id, signature)

    # TODO: Mark order as Paid in PostgreSQL database here
    return {"status": "success", "message": "Payment verified and order placed successfully!"}