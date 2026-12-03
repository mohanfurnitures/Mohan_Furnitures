from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel

from app.db.database import get_db
from app.db import models
from app.auth import require_permission

router = APIRouter(prefix="/api/products", tags=["Product Variants"])

class VariantBase(BaseModel):
    sku: str
    wood_type: Optional[str] = None
    wood_finish: Optional[str] = None
    colour: Optional[str] = None
    dimensions: Optional[str] = None
    customization_options: Optional[dict] = {}
    price: float
    stock_quantity: int = 0
    min_stock_threshold: int = 5
    variant_images: Optional[List[str]] = []

class VariantCreate(VariantBase):
    pass

class VariantUpdate(BaseModel):
    sku: Optional[str] = None
    wood_type: Optional[str] = None
    wood_finish: Optional[str] = None
    colour: Optional[str] = None
    dimensions: Optional[str] = None
    customization_options: Optional[dict] = None
    price: Optional[float] = None
    stock_quantity: Optional[int] = None
    min_stock_threshold: Optional[int] = None
    variant_images: Optional[List[str]] = None

@router.get("/{product_id}/variants")
def get_product_variants(product_id: int, db: Session = Depends(get_db)):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product.variants

@router.post("/{product_id}/variants", status_code=status.HTTP_201_CREATED)
def create_product_variant(
    product_id: int,
    variant_in: VariantCreate,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("catalog:write"))
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    existing = db.query(models.ProductVariant).filter(models.ProductVariant.sku == variant_in.sku).first()
    if existing:
        raise HTTPException(status_code=400, detail="Variant SKU already exists")

    new_variant = models.ProductVariant(
        product_id=product_id,
        **variant_in.dict()
    )
    db.add(new_variant)
    db.commit()
    db.refresh(new_variant)
    return new_variant

@router.put("/variants/{variant_id}")
def update_product_variant(
    variant_id: int,
    variant_in: VariantUpdate,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("catalog:write"))
):
    variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")

    update_data = variant_in.dict(exclude_unset=True)
    for key, value in update_data.items():
        setattr(variant, key, value)

    db.commit()
    db.refresh(variant)
    return variant

@router.delete("/variants/{variant_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product_variant(
    variant_id: int,
    db: Session = Depends(get_db),
    _: models.AdminUser = Depends(require_permission("catalog:write"))
):
    variant = db.query(models.ProductVariant).filter(models.ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")
    db.delete(variant)
    db.commit()
    return None