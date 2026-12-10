
import logging
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from app.db.models import Product
from app.zoho_auth import zoho_client

logger = logging.getLogger(__name__)

STATIC_ZOHO_DIR = Path(__file__).resolve().parent.parent / "static" / "zoho_items"
Q2 = Decimal("0.01")

# Supported image formats and their actual file signatures.
IMAGE_SIGNATURES = {
    "jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
    "png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
    "webp": lambda data: (
        len(data) >= 12
        and data.startswith(b"RIFF")
        and data[8:12] == b"WEBP"
    ),
}


def _to_money(value: Any) -> Decimal:
    """Convert a Zoho price to a two-decimal Decimal safely."""
    try:
        return Decimal(
            str(value if value not in (None, "") else "0")
        ).quantize(Q2)
    except (InvalidOperation, TypeError, ValueError):
        return Decimal("0.00")


def _extract_gst_rate(item: Dict[str, Any]) -> Decimal:
    for preference in item.get("item_tax_preferences") or []:
        if (
            preference.get("tax_specification") == "intra"
            and preference.get("tax_percentage") is not None
        ):
            return _to_money(preference["tax_percentage"])

    tax_percentage = item.get("tax_percentage")
    return (
        _to_money(tax_percentage)
        if tax_percentage not in (None, "")
        else Decimal("0.00")
    )


def _resolve_product_code(
    sku: Optional[str], zoho_item_id: str
) -> str:
    clean_sku = (sku or "").strip()
    return clean_sku if clean_sku else f"ZOHO-{zoho_item_id}"


def _normalize_zoho_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize a Zoho item without modifying the database."""
    zoho_item_id = str(item.get("item_id") or "").strip()
    sku = (item.get("sku") or "").strip() or None
    product_code = _resolve_product_code(sku, zoho_item_id)
    name = (item.get("name") or "").strip() or f"Item {zoho_item_id}"
    category = (item.get("category_name") or "").strip() or "General"

    description = (
        (item.get("description") or "").strip()
        or f"{name} from Mohan Furnitures catalog."
    )

    status = str(item.get("status") or "").strip().lower()
    item_type = str(item.get("item_type") or "").strip().lower()
    track_inventory = item.get("track_inventory") is True

    raw_stock = item.get("available_for_sale_stock")
    if raw_stock is None:
        raw_stock = item.get("available_stock")
    if raw_stock is None:
        raw_stock = item.get("stock_on_hand", 0)

    try:
        stock_qty = max(0.0, float(raw_stock or 0))
    except (TypeError, ValueError):
        stock_qty = 0.0

    # Zoho Books "rate" remains the only storefront selling-price source.
    rate = _to_money(item.get("rate"))

    image_name = (item.get("image_name") or "").strip()
    image_type = (
        (item.get("image_type") or "")
        .strip()
        .lower()
        .lstrip(".")
    )

    if not image_type and "." in image_name:
        image_type = image_name.rsplit(".", 1)[1].lower()

    if image_type not in {"jpg", "jpeg", "png", "webp"}:
        image_type = "jpeg"

    eligible = (
        status == "active"
        and item_type == "inventory"
        and track_inventory
        and rate > Decimal("0.00")
    )

    return {
        "zoho_item_id": zoho_item_id,
        "sku": sku,
        "product_code": product_code,
        "name": name,
        "category": category,
        "description": description,
        "price": rate,
        "gst_rate": _extract_gst_rate(item),
        "stock_qty": stock_qty,
        "in_stock": stock_qty > 0,
        "is_active": status == "active",
        "item_type": item_type,
        "track_inventory": track_inventory,
        "eligible": eligible,
        "has_image": bool(image_name),
        "image_ext": image_type,
        "last_synced_at": datetime.now(timezone.utc),
    }


def _detect_image_extension(data: bytes) -> Optional[str]:
    """Identify an image using its actual binary signature."""
    for extension, validator in IMAGE_SIGNATURES.items():
        if validator(data):
            return extension

    return None


def _is_valid_image_file(path: Path) -> bool:
    """Check that a cached file is a supported, non-empty image."""
    try:
        if not path.is_file() or path.stat().st_size == 0:
            return False

        with path.open("rb") as image_file:
            header = image_file.read(16)

        return _detect_image_extension(header) is not None

    except OSError:
        return False


async def download_zoho_item_image(
    zoho_item_id: str,
    ext: str = "jpeg",
) -> Optional[str]:
    """
    Download a Zoho image and return its local static URL.

    Existing valid cached images are reused.
    Invalid responses are rejected.
    Files are written atomically after validation.
    """
    if not zoho_item_id:
        return None

    STATIC_ZOHO_DIR.mkdir(parents=True, exist_ok=True)

    requested_ext = ext.lower().lstrip(".")

    if requested_ext == "jpg":
        requested_ext = "jpeg"

    if requested_ext not in IMAGE_SIGNATURES:
        requested_ext = "jpeg"

    # Reuse an existing file only if its actual image signature is valid.
    for candidate_ext in (requested_ext, "jpeg", "png", "webp"):
        existing = STATIC_ZOHO_DIR / (
            f"{zoho_item_id}.{candidate_ext}"
        )

        if _is_valid_image_file(existing):
            actual_ext = _detect_image_extension(
                existing.read_bytes()[:16]
            )

            if actual_ext:
                return f"/static/zoho_items/{existing.name}"

    token = await zoho_client.get_access_token()

    url = (
        f"{zoho_client.base_url}/items/"
        f"{zoho_item_id}/image"
    )

    params = {
        "organization_id": zoho_client.org_id
    }

    headers = {
        "Authorization": f"Zoho-oauthtoken {token}"
    }

    response: Optional[httpx.Response] = None

    for attempt in range(2):
        await zoho_client._pace()

        try:
            async with httpx.AsyncClient(
                timeout=45.0,
                follow_redirects=True,
            ) as client:
                response = await client.get(
                    url,
                    params=params,
                    headers=headers,
                )

            if response.status_code == 401 and attempt == 0:
                token = await zoho_client.get_access_token(
                    force_refresh=True
                )

                headers["Authorization"] = (
                    f"Zoho-oauthtoken {token}"
                )
                continue

            break

        except httpx.RequestError as exc:
            if attempt == 1:
                logger.warning(
                    "Image download failed for Zoho item %s: %s",
                    zoho_item_id,
                    exc,
                )
                return None

    if response is None or response.status_code != 200:
        logger.warning(
            "Zoho returned an unsuccessful image response for %s",
            zoho_item_id,
        )
        return None

    content_type = (
        response.headers.get("content-type") or ""
    ).lower()

    # Do not accept HTML, JSON, or other non-image responses.
    if (
        not content_type.startswith("image/")
        or not response.content
    ):
        logger.warning(
            "Invalid image content type for Zoho item %s: %s",
            zoho_item_id,
            content_type,
        )
        return None

    actual_ext = _detect_image_extension(response.content)

    if actual_ext is None:
        logger.warning(
            "Image signature validation failed for Zoho item %s",
            zoho_item_id,
        )
        return None

    filename = f"{zoho_item_id}.{actual_ext}"
    file_path = STATIC_ZOHO_DIR / filename
    temporary_path = STATIC_ZOHO_DIR / f"{filename}.tmp"

    try:
        temporary_path.write_bytes(response.content)
        temporary_path.replace(file_path)

    except OSError:
        logger.exception(
            "Could not save Zoho image for item %s",
            zoho_item_id,
        )

        if temporary_path.exists():
            temporary_path.unlink(missing_ok=True)

        return None

    return f"/static/zoho_items/{filename}"


async def fetch_all_zoho_items(
    per_page: int = 200,
) -> List[Dict[str, Any]]:
    all_items: List[Dict[str, Any]] = []
    page = 1

    while True:
        response = await zoho_client.request(
            "GET",
            "/items",
            params={
                "page": page,
                "per_page": per_page,
            },
        )

        all_items.extend(response.get("items") or [])

        page_context = response.get("page_context") or {}

        if not page_context.get("has_more_page"):
            break

        page += 1

    return all_items


def _find_product_by_zoho_id(
    db: Session,
    zoho_item_id: str,
) -> Optional[Product]:
    """Only exact Zoho ID matching is allowed."""
    if not zoho_item_id:
        return None

    return (
        db.query(Product)
        .filter(Product.zoho_item_id == zoho_item_id)
        .first()
    )


def _create_product_from_zoho(
    db: Session,
    normalized: Dict[str, Any],
    image_url: Optional[str],
) -> Product:
    """Create a product during the regular inventory sync only."""
    product_code = normalized["product_code"]

    code_conflict = (
        db.query(Product)
        .filter(Product.product_code == product_code)
        .first()
    )

    if code_conflict:
        product_code = (
            f"{product_code}-"
            f"{normalized['zoho_item_id'][-6:]}"
        )

    product = Product(
        zoho_item_id=normalized["zoho_item_id"],
        product_code=product_code,
        title=normalized["name"],
        category=normalized["category"],
        price=normalized["price"],
        description=normalized["description"],
        image_url=image_url,
        in_stock=normalized["in_stock"],
        hidden=False,
        view_images=[image_url] if image_url else [],
        open_door_image=None,
    )

    db.add(product)
    db.flush()

    return product


async def sync_zoho_images_to_db(
    db: Session,
) -> Dict[str, Any]:
    """
    Image-only Zoho synchronization.

    Updates ONLY:
      - Product.image_url
      - Product.view_images

    Does not create products or modify any other product fields.

    Existing image references are preserved if a download fails.
    Eligible items without Zoho image metadata have their image
    references cleared so the storefront displays its placeholder.
    """
    zoho_items = await fetch_all_zoho_items()

    updated_count = 0
    images_downloaded_count = 0
    images_reused_count = 0
    missing_metadata_count = 0
    download_failed_count = 0
    unmatched_products_count = 0
    skipped_ineligible_count = 0

    try:
        for raw_item in zoho_items:
            normalized = _normalize_zoho_item(raw_item)

            zoho_item_id = normalized["zoho_item_id"]

            if not zoho_item_id:
                continue

            if not normalized["eligible"]:
                skipped_ineligible_count += 1
                continue

            # Never create a product during image-only synchronization.
            product = _find_product_by_zoho_id(
                db,
                zoho_item_id,
            )

            if product is None:
                unmatched_products_count += 1
                continue

            # No image metadata in Zoho: clear image references.
            if not normalized["has_image"]:
                product.image_url = None
                product.view_images = []

                updated_count += 1
                missing_metadata_count += 1
                continue

            # Check whether the image is already cached and valid.
            was_cached = any(
                _is_valid_image_file(
                    STATIC_ZOHO_DIR / f"{zoho_item_id}.{candidate_ext}"
                )
                for candidate_ext in (
                    normalized["image_ext"],
                    "jpeg",
                    "png",
                    "webp",
                )
            )

            image_url = await download_zoho_item_image(
                zoho_item_id,
                normalized["image_ext"],
            )

            # Preserve the existing database references if downloading
            # fails. Do not replace them with a broken image URL.
            if not image_url:
                download_failed_count += 1

                logger.warning(
                    "Image sync skipped for Zoho item %s",
                    zoho_item_id,
                )
                continue

            product.image_url = image_url
            product.view_images = [image_url]

            updated_count += 1

            if was_cached:
                images_reused_count += 1
            else:
                images_downloaded_count += 1

        db.commit()

    except Exception:
        db.rollback()

        logger.exception(
            "Zoho image-only sync failed; database changes rolled back"
        )

        raise

    summary = {
        "total_zoho_items": len(zoho_items),
        "eligible_items_processed": (
            updated_count + unmatched_products_count
        ),
        "products_image_fields_updated": updated_count,
        "images_downloaded": images_downloaded_count,
        "images_reused": images_reused_count,
        "missing_zoho_image_metadata": missing_metadata_count,
        "image_download_failures": download_failed_count,
        "unmatched_database_products": unmatched_products_count,
        "skipped_ineligible": skipped_ineligible_count,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }

    logger.info(
        "Zoho image-only sync complete: %s",
        summary,
    )

    return summary


async def sync_inventory_to_db(
    db: Session,
    create_missing: bool = True,
) -> Dict[str, Any]:
    """
    Regular Zoho inventory synchronization.

    Preserves existing inventory and pricing synchronization behaviour.
    """
    zoho_items = await fetch_all_zoho_items()

    created_count = 0
    updated_count = 0
    hidden_count = 0
    skipped_zero_price_count = 0
    skipped_ineligible_count = 0
    images_downloaded_count = 0
    out_of_stock_count = 0

    try:
        for raw_item in zoho_items:
            normalized = _normalize_zoho_item(raw_item)
            zoho_item_id = normalized["zoho_item_id"]

            if not zoho_item_id:
                continue

            existing_product = _find_product_by_zoho_id(
                db,
                zoho_item_id,
            )

            if not normalized["eligible"]:
                if normalized["price"] <= Decimal("0.00") and (
                    normalized["is_active"]
                    and normalized["item_type"] == "inventory"
                    and normalized["track_inventory"]
                ):
                    skipped_zero_price_count += 1
                else:
                    skipped_ineligible_count += 1

                if existing_product and not existing_product.hidden:
                    existing_product.hidden = True
                    hidden_count += 1

                continue

            if existing_product is None and not create_missing:
                continue

            image_url: Optional[str] = None

            if normalized["has_image"]:
                image_url = await download_zoho_item_image(
                    zoho_item_id,
                    normalized["image_ext"],
                )

                if image_url:
                    images_downloaded_count += 1

            if existing_product is None:
                _create_product_from_zoho(
                    db,
                    normalized,
                    image_url,
                )

                created_count += 1

            else:
                existing_product.zoho_item_id = zoho_item_id

                existing_product.product_code = (
                    normalized["product_code"]
                    if not db.query(Product)
                    .filter(
                        Product.product_code == normalized["product_code"],
                        Product.id != existing_product.id,
                    )
                    .first()
                    else existing_product.product_code
                )

                existing_product.title = normalized["name"]
                existing_product.category = normalized["category"]
                existing_product.price = normalized["price"]
                existing_product.description = normalized["description"]
                existing_product.in_stock = normalized["in_stock"]

                existing_product.image_url = image_url
                existing_product.view_images = (
                    [image_url] if image_url else []
                )

                # Preserve manual administrator hide decisions.
                updated_count += 1

            if not normalized["in_stock"]:
                out_of_stock_count += 1

        db.commit()

    except Exception:
        db.rollback()

        logger.exception(
            "Zoho catalogue sync failed; database changes rolled back"
        )

        raise

    summary = {
        "total_zoho_items": len(zoho_items),
        "created_new": created_count,
        "updated_existing": updated_count,
        "hidden_existing": hidden_count,
        "skipped_ineligible": skipped_ineligible_count,
        "skipped_zero_price": skipped_zero_price_count,
        "images_synced": images_downloaded_count,
        "out_of_stock": out_of_stock_count,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }

    logger.info(
        "Zoho catalogue sync complete: %s",
        summary,
    )

    return summary


async def get_live_item_stock(
    zoho_item_id: str,
) -> Dict[str, Any]:
    response = await zoho_client.request(
        "GET",
        f"/items/{zoho_item_id}",
    )

    item = response.get("item") or {}

    return _normalize_zoho_item(item)
