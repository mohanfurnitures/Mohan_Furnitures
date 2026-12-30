import asyncio
from contextlib import asynccontextmanager
from decimal import Decimal, ROUND_HALF_UP
import json as _json
import logging
import os
import uuid
from typing import List, Optional
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.auth import (
    Token,
    authenticate_admin_user,
    create_access_token,
    require_admin_auth,
    require_permission,
)
from app.db import models
from app.db.database import SessionLocal, engine, get_db
from app.services.zoho_outbox_worker import drain_zoho_outbox
from app.zoho_auth import ZohoRateLimitError
from app.zoho_inventory_sync import sync_inventory_to_db

# ERP Routers
from app.api.customers import router as customers_router
from app.api.inventory import router as inventory_router
from app.api.orders import router as orders_router
from app.api.reports import router as reports_router
from app.api.reviews import router as reviews_router
from app.api.variants import router as variants_router
from app.api.visitor import router as visitor_router
from app.api.delivery_config import router as delivery_config_router


def round_to_999(amount: Decimal) -> Decimal:
    if amount <= Decimal("0"):
        return Decimal("0.00")
    thousands = ((amount + Decimal("1")) / Decimal("1000")).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )
    snapped = thousands * Decimal("1000") - Decimal("1")
    return max(Decimal("999.00"), snapped).quantize(Decimal("0.01"))


logger = logging.getLogger(__name__)

# Directories and Configuration
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(os.path.dirname(BASE_DIR), "static")
UPLOAD_DIR = os.path.join(STATIC_DIR, "uploads")

os.makedirs(STATIC_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
MAX_VIDEO_UPLOAD_BYTES = int(os.getenv("MAX_VIDEO_UPLOAD_BYTES", str(50 * 1024 * 1024)))
ZOHO_OUTBOX_POLL_SECONDS = float(os.getenv("ZOHO_OUTBOX_POLL_SECONDS", "10.0"))

MP4_BRANDS = {b"isom", b"iso2", b"mp41", b"mp42", b"avc1", b"M4V ", b"M4A ", b"f4v "}


def detect_image_extension(data: bytes) -> Optional[str]:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] in {
        b"avif", b"avis", b"mif1", b"msf1"
    }:
        return ".avif"
    return None


def detect_mp4_extension(data: bytes) -> Optional[str]:
    if len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] in MP4_BRANDS:
        return ".mp4"
    return None


async def read_validated_upload(upload: UploadFile) -> tuple[bytes, str]:
    content = await upload.read(MAX_UPLOAD_BYTES + 1)

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded file exceeds maximum allowed size of {MAX_UPLOAD_BYTES} bytes.",
        )

    ext = detect_image_extension(content)

    if not ext:
        raise HTTPException(
            status_code=400,
            detail="Invalid or unsupported image file signature.",
        )

    return content, ext


async def read_validated_video_upload(upload: UploadFile) -> tuple[bytes, str]:
    content = await upload.read(MAX_VIDEO_UPLOAD_BYTES + 1)

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded video file is empty.")

    if len(content) > MAX_VIDEO_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded video exceeds maximum allowed size of {MAX_VIDEO_UPLOAD_BYTES} bytes.",
        )

    ext = detect_mp4_extension(content)

    if not ext:
        raise HTTPException(
            status_code=400,
            detail="Invalid or unsupported MP4 video file signature.",
        )

    return content, ext


def _parse_json_list(raw: Optional[str]) -> Optional[List[str]]:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return []
    try:
        parsed = _json.loads(cleaned)
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if str(item).strip()]
    except ValueError:
        pass
    return [line.strip() for line in cleaned.splitlines() if line.strip()]


def remove_uploaded_files(file_paths: List[str]):
    for path in file_paths:
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception as e:
            logger.error(f"Failed to remove file {path}: {e}")


async def _zoho_outbox_loop(stop_event: asyncio.Event):
    """Background worker that drains pending Zoho outbox events safely."""

    while not stop_event.is_set():
        db = SessionLocal()

        try:
            await drain_zoho_outbox(db, batch_size=25)
        except Exception:
            logger.exception("Error in Zoho outbox background loop")
        finally:
            db.close()

        try:
            await asyncio.wait_for(
                stop_event.wait(),
                timeout=ZOHO_OUTBOX_POLL_SECONDS,
            )
        except asyncio.TimeoutError:
            continue


@asynccontextmanager
async def lifespan(app: FastAPI):
    env_name = os.getenv("ENV", "development").lower()

    if env_name == "test" and engine.dialect.name == "sqlite":
        models.Base.metadata.create_all(bind=engine)

    stop_event = asyncio.Event()
    worker_task = None

    zoho_worker_enabled = (
        os.getenv("ZOHO_OUTBOX_ENABLED", "false").lower()
        in {"true", "1", "yes", "on"}
    )

    if zoho_worker_enabled:
        logger.info("Zoho outbox background worker enabled.")
        worker_task = asyncio.create_task(_zoho_outbox_loop(stop_event))
    else:
        logger.info("Zoho outbox background worker disabled.")

    try:
        yield
    finally:
        if worker_task:
            stop_event.set()
            await worker_task


app = FastAPI(title="Mohan Furnitures API", lifespan=lifespan)

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOW_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://mohan-furnitures.onrender.com",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)

static_files = StaticFiles(directory=STATIC_DIR)
# Older images were committed under app/static; search there if not found in STATIC_DIR.
static_files.all_directories.append(os.path.join(BASE_DIR, "static"))
app.mount("/static", static_files, name="static")

app.include_router(reviews_router)
app.include_router(variants_router)
app.include_router(inventory_router)
app.include_router(orders_router)
app.include_router(customers_router)
app.include_router(visitor_router)
app.include_router(delivery_config_router)
app.include_router(reports_router)


class AdminProductUpdateSchema(BaseModel):
    title: Optional[str] = None
    product_code: Optional[str] = None
    category: Optional[str] = None
    price: Optional[float] = None
    mrp: Optional[float] = None
    offer_price: Optional[float] = None
    dimensions: Optional[str] = None
    material: Optional[str] = None
    finishes: Optional[List[str]] = None
    specifications: Optional[List[str]] = None
    delivery_timeline: Optional[str] = None
    stock_quantity: Optional[int] = None
    description: Optional[str] = None
    in_stock: Optional[bool] = None
    hidden: Optional[bool] = None
    image_url: Optional[str] = None
    view_images: Optional[List[str]] = None
    videos: Optional[List[str]] = None
    open_door_image: Optional[str] = None


@app.post("/api/auth/token", response_model=Token)
async def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    admin_user = authenticate_admin_user(
        db,
        form_data.username,
        form_data.password,
    )

    if not admin_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect admin username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(
        subject=admin_user.username,
        roles=admin_user.roles or [],
        permissions=admin_user.permissions or [],
    )

    return {"access_token": access_token, "token_type": "bearer"}


@app.post("/api/upload")
async def upload_media(
    file: UploadFile = File(...),
    admin: str = Depends(require_admin_auth),
):
    header_probe = await file.read(16)
    await file.seek(0)

    if detect_mp4_extension(header_probe):
        content, ext = await read_validated_video_upload(file)
        unique_name = f"{uuid.uuid4().hex}{ext}"
        file_path = os.path.join(UPLOAD_DIR, unique_name)
        with open(file_path, "wb") as buffer:
            buffer.write(content)
        return {"video_url": f"/static/uploads/{unique_name}", "url": f"/static/uploads/{unique_name}"}

    content, ext = await read_validated_upload(file)
    unique_name = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)

    with open(file_path, "wb") as buffer:
        buffer.write(content)

    return {"image_url": f"/static/uploads/{unique_name}", "url": f"/static/uploads/{unique_name}"}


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
    admin_user: models.AdminUser = Depends(require_permission("products:write")),
):
    product = db.query(models.Product).filter(
        models.Product.id == product_id
    ).first()

    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    updates = payload.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field == "hidden" and not hasattr(product, "hidden"):
            continue
        setattr(product, field, value)

    if (
        "view_images" in updates
        and updates["view_images"]
        and "image_url" not in updates
    ):
        if not product.image_url or product.image_url not in updates["view_images"]:
            product.image_url = updates["view_images"][0]

    db.commit()
    db.refresh(product)

    return product


@app.get("/api/products")
async def get_products(
    sync_from_zoho: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    try:
        if sync_from_zoho:
            await sync_inventory_to_db(db, create_missing=True)

        query = (
            db.query(models.Product)
            .options(selectinload(models.Product.variants))
            .filter(
                models.Product.zoho_item_id.isnot(None),
                models.Product.zoho_item_id != "",
                models.Product.hidden.is_(False),
                models.Product.price.isnot(None),
                models.Product.price > 0,
            )
        )

        if hasattr(models.Product, "status"):
            query = query.filter(models.Product.status == "active")

        products = query.order_by(models.Product.id.asc()).all()
    except ZohoRateLimitError as exc:
        logger.warning("Zoho rate limit encountered while serving /api/products: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Zoho Books rate limit reached. Please retry shortly.",
        ) from exc
    except SQLAlchemyError as exc:
        logger.exception("Database error while fetching /api/products")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable while retrieving products.",
        ) from exc
    except Exception as exc:
        logger.exception("Failed to retrieve products from Zoho-backed catalogue")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to retrieve active products from Zoho Books.",
        ) from exc

    return [
        {
            "id": product.id,
            "zoho_item_id": product.zoho_item_id,
            "product_code": product.product_code,
            "title": product.title,
            "name": product.title,
            "category": product.category,
            "price": float(product.price) if product.price is not None else None,
            "mrp": float(product.mrp) if product.mrp is not None else None,
            "offer_price": float(product.offer_price) if product.offer_price is not None else None,
            "dimensions": product.dimensions,
            "material": product.material,
            "finishes": product.finishes or [],
            "specifications": product.specifications or [],
            "delivery_timeline": product.delivery_timeline,
            "stock_quantity": product.stock_quantity,
            "description": product.description,
            "image_url": product.image_url,
            "in_stock": product.in_stock,
            "view_images": product.view_images or [],
            "videos": product.videos or [],
            "open_door_image": product.open_door_image,
            "variants": [
                {
                    "id": variant.id,
                    "sku": variant.sku,
                    "wood_type": variant.wood_type,
                    "wood_finish": variant.wood_finish,
                    "colour": variant.colour,
                    "dimensions": variant.dimensions,
                    "price": float(variant.price) if variant.price is not None else None,
                    "stock_quantity": variant.stock_quantity,
                    "variant_images": variant.variant_images or [],
                }
                for variant in product.variants
            ],
        }
        for product in products
    ]


@app.post("/api/products")
async def create_product(
    category: str = Form(...),
    price: float = Form(...),
    images: List[UploadFile] = File([]),
    video_files: List[UploadFile] = File([]),
    open_door_image: Optional[UploadFile] = File(None),
    sku: Optional[str] = Form(None),
    name: Optional[str] = Form(None),
    product_code: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    mrp: Optional[float] = Form(None),
    offer_price: Optional[float] = Form(None),
    dimensions: Optional[str] = Form(None),
    material: Optional[str] = Form(None),
    finishes: Optional[str] = Form(None),
    specifications: Optional[str] = Form(None),
    delivery_timeline: Optional[str] = Form(None),
    stock_quantity: Optional[int] = Form(None),
    videos: Optional[str] = Form(None),
    description: Optional[str] = Form(""),
    in_stock: bool = Form(True),
    db: Session = Depends(get_db),
    admin_user: models.AdminUser = Depends(require_permission("products:write")),
):
    product_title = name if name is not None else title

    if not product_title or not product_title.strip():
        raise HTTPException(
            status_code=422,
            detail="Product name is required.",
        )

    product_code_value = sku if sku is not None else product_code
    product_code_value = (
        product_code_value.strip() if product_code_value else None
    )

    image_files = [image for image in images if image.filename]
    mp4_uploads = [vid for vid in video_files if vid.filename]

    validated_images: List[tuple[bytes, str]] = []
    for image in image_files:
        validated_images.append(await read_validated_upload(image))

    validated_videos: List[tuple[bytes, str]] = []
    for vid in mp4_uploads:
        validated_videos.append(await read_validated_video_upload(vid))

    validated_open_door: Optional[tuple[bytes, str]] = None
    if open_door_image and open_door_image.filename:
        validated_open_door = await read_validated_upload(open_door_image)

    saved_file_paths = []
    saved_image_paths = []
    saved_video_paths = _parse_json_list(videos) or []
    saved_open_door_image = None

    try:
        for content, ext in validated_images:
            unique_name = f"{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                buffer.write(content)
            saved_image_paths.append(f"/static/uploads/{unique_name}")

        for content, ext in validated_videos:
            unique_name = f"{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                buffer.write(content)
            saved_video_paths.append(f"/static/uploads/{unique_name}")

        if validated_open_door is not None:
            content, ext = validated_open_door
            unique_name = f"open_{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            saved_file_paths.append(file_path)
            with open(file_path, "wb") as buffer:
                buffer.write(content)
            saved_open_door_image = f"/static/uploads/{unique_name}"

    except OSError as error:
        remove_uploaded_files(saved_file_paths)
        raise HTTPException(
            status_code=500,
            detail="Failed to save product media.",
        ) from error

    new_prod = models.Product(
        product_code=product_code_value or None,
        title=product_title.strip(),
        category=category,
        price=price,
        mrp=mrp,
        offer_price=offer_price,
        dimensions=dimensions.strip() if dimensions else None,
        material=material.strip() if material else None,
        finishes=_parse_json_list(finishes) or [],
        specifications=_parse_json_list(specifications) or [],
        delivery_timeline=delivery_timeline.strip() if delivery_timeline else None,
        stock_quantity=stock_quantity,
        description=description or "",
        image_url=saved_image_paths[0] if saved_image_paths else None,
        view_images=saved_image_paths,
        videos=saved_video_paths,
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
async def update_product(
    product_id: int,
    category: str = Form(...),
    price: float = Form(...),
    images: List[UploadFile] = File([]),
    video_files: List[UploadFile] = File([]),
    open_door_image: Optional[UploadFile] = File(None),
    sku: Optional[str] = Form(None),
    name: Optional[str] = Form(None),
    product_code: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    mrp: Optional[float] = Form(None),
    offer_price: Optional[float] = Form(None),
    dimensions: Optional[str] = Form(None),
    material: Optional[str] = Form(None),
    finishes: Optional[str] = Form(None),
    specifications: Optional[str] = Form(None),
    delivery_timeline: Optional[str] = Form(None),
    stock_quantity: Optional[int] = Form(None),
    videos: Optional[str] = Form(None),
    description: Optional[str] = Form(""),
    db: Session = Depends(get_db),
    admin_user: models.AdminUser = Depends(require_permission("products:write")),
):
    db_product = db.query(models.Product).filter(
        models.Product.id == product_id
    ).first()

    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")

    product_title = name if name is not None else title

    if product_title:
        db_product.title = product_title.strip()

    db_product.category = category
    db_product.price = price
    db_product.description = description or ""

    if mrp is not None:
        db_product.mrp = mrp
    if offer_price is not None:
        db_product.offer_price = offer_price
    if dimensions is not None:
        db_product.dimensions = dimensions.strip() or None
    if material is not None:
        db_product.material = material.strip() or None
    if finishes is not None:
        db_product.finishes = _parse_json_list(finishes) or []
    if specifications is not None:
        db_product.specifications = _parse_json_list(specifications) or []
    if delivery_timeline is not None:
        db_product.delivery_timeline = delivery_timeline.strip() or None
    if stock_quantity is not None:
        db_product.stock_quantity = stock_quantity
    if videos is not None:
        db_product.videos = _parse_json_list(videos) or []

    if sku or product_code:
        db_product.product_code = (sku or product_code).strip()

    image_files = [image for image in images if image.filename]
    mp4_uploads = [vid for vid in video_files if vid.filename]

    validated_images: List[tuple[bytes, str]] = []
    for image in image_files:
        validated_images.append(await read_validated_upload(image))

    validated_videos: List[tuple[bytes, str]] = []
    for vid in mp4_uploads:
        validated_videos.append(await read_validated_video_upload(vid))

    validated_open_door: Optional[tuple[bytes, str]] = None
    if open_door_image and open_door_image.filename:
        validated_open_door = await read_validated_upload(open_door_image)

    if validated_images:
        saved_image_paths = []
        for content, ext in validated_images:
            unique_name = f"{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            with open(file_path, "wb") as buffer:
                buffer.write(content)
            saved_image_paths.append(f"/static/uploads/{unique_name}")

        db_product.view_images = saved_image_paths
        db_product.image_url = saved_image_paths[0]

    if validated_videos:
        existing_vids = list(db_product.videos or [])
        for content, ext in validated_videos:
            unique_name = f"{uuid.uuid4().hex}{ext}"
            file_path = os.path.join(UPLOAD_DIR, unique_name)
            with open(file_path, "wb") as buffer:
                buffer.write(content)
            existing_vids.append(f"/static/uploads/{unique_name}")
        db_product.videos = existing_vids

    if validated_open_door is not None:
        content, ext = validated_open_door
        unique_name = f"open_{uuid.uuid4().hex}{ext}"
        file_path = os.path.join(UPLOAD_DIR, unique_name)
        with open(file_path, "wb") as buffer:
            buffer.write(content)
        db_product.open_door_image = f"/static/uploads/{unique_name}"

    db.commit()
    db.refresh(db_product)

    return db_product


@app.delete("/api/products/{product_id}")
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    admin_user: models.AdminUser = Depends(require_permission("products:write")),
):
    prod = db.query(models.Product).filter(
        models.Product.id == product_id
    ).first()

    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")

    db.delete(prod)
    db.commit()

    return {"message": "Product deleted successfully"}
from app.api.auth_recovery import router as auth_recovery_router
app.include_router(auth_recovery_router)
from app.api.admin_users import router as admin_users_router
app.include_router(admin_users_router)
