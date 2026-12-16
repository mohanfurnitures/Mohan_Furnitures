import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import Product
from app.db.schemas import ProductResponse

router = APIRouter(prefix="/api/products", tags=["Products"])

UPLOAD_DIR = Path("app/static/uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_VIDEO_EXTS = {".mp4"}
MAX_VIDEO_BYTES = 100 * 1024 * 1024  # 100 MB per video
CHUNK_SIZE = 1024 * 1024  # 1 MB chunks


def _save_upload_file(upload: UploadFile, allowed_exts: set[str], max_bytes: Optional[int] = None) -> str:
    raw_name = Path(upload.filename or "").name
    ext = Path(raw_name).suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext or 'unknown'}'. Allowed: {', '.join(sorted(allowed_exts))}",
        )

    if ext in ALLOWED_VIDEO_EXTS and upload.content_type and upload.content_type.lower() not in {
        "video/mp4",
        "application/octet-stream",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid MP4 content-type '{upload.content_type}'.",
        )

    unique_name = f"{uuid.uuid4().hex}{ext}"
    dest_path = UPLOAD_DIR / unique_name
    total_bytes = 0

    try:
        with dest_path.open("wb") as buffer:
            while True:
                chunk = upload.file.read(CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if max_bytes is not None and total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File '{raw_name}' exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MB).",
                    )
                buffer.write(chunk)
    except Exception:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        raise
    finally:
        upload.file.close()

    return f"/static/uploads/{unique_name}"


@router.get("", response_model=List[ProductResponse])
def get_all_products(db: Session = Depends(get_db)):
    return db.query(Product).all()


@router.get("/{product_id}", response_model=ProductResponse)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@router.post("", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
async def create_product(
    sku: str = Form(...),
    name: str = Form(...),
    category: str = Form(...),
    price: float = Form(...),
    description: Optional[str] = Form(None),
    images: List[UploadFile] = File([]),
    videos: List[UploadFile] = File([]),
    db: Session = Depends(get_db),
):
    image_urls = [
        _save_upload_file(image, ALLOWED_IMAGE_EXTS)
        for image in images
        if image and image.filename
    ]
    video_urls = [
        _save_upload_file(video, ALLOWED_VIDEO_EXTS, max_bytes=MAX_VIDEO_BYTES)
        for video in videos
        if video and video.filename
    ]

    primary_image = image_urls[0] if image_urls else None

    db_product = Product(
        sku=sku,
        name=name,
        category=category,
        price=price,
        description=description,
        image_url=primary_image,
        view_images=image_urls,
        videos=video_urls,
    )
    db.add(db_product)
    db.commit()
    db.refresh(db_product)
    return db_product


@router.put("/{product_id}", response_model=ProductResponse)
async def update_product(
    product_id: int,
    name: str = Form(...),
    category: str = Form(...),
    price: float = Form(...),
    description: Optional[str] = Form(None),
    images: List[UploadFile] = File([]),
    videos: List[UploadFile] = File([]),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    product.name = name
    product.category = category
    product.price = price
    product.description = description

    if images:
        new_image_urls = [
            _save_upload_file(image, ALLOWED_IMAGE_EXTS)
            for image in images
            if image and image.filename
        ]
        if new_image_urls:
            product.view_images = new_image_urls
            product.image_url = new_image_urls[0]

    if videos:
        new_video_urls = [
            _save_upload_file(video, ALLOWED_VIDEO_EXTS, max_bytes=MAX_VIDEO_BYTES)
            for video in videos
            if video and video.filename
        ]
        existing_videos = list(product.videos or [])
        existing_videos.extend(new_video_urls)
        product.videos = existing_videos

    db.commit()
    db.refresh(product)
    return product


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(product)
    db.commit()
    return None