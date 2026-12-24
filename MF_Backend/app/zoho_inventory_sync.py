import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.db.models import Product, ProductVariant
from app.zoho_auth import zoho_client

logger = logging.getLogger(__name__)

# Must match the folder main.py mounts at /static (MF_Backend/static),
# independent of the directory the process is started from.
STATIC_ZOHO_DIR = Path(__file__).resolve().parents[1] / "static" / "zoho_items"


def _extract_gst_rate(item: Dict[str, Any]) -> float:
    for pref in item.get("item_tax_preferences") or []:
        if pref.get("tax_specification") == "intra" and pref.get("tax_percentage") is not None:
            return float(pref["tax_percentage"])
    tax_pct = item.get("tax_percentage")
    return float(tax_pct) if tax_pct not in (None, "") else 0.0


def _normalize_zoho_item(item: Dict[str, Any]) -> Dict[str, Any]:
    zoho_item_id = str(item.get("item_id", "")).strip()
    sku = (item.get("sku") or "").strip() or None
    name = (item.get("name") or "").strip() or f"Item {zoho_item_id}"
    category_name = (item.get("category_name") or "").strip() or "General"
    description = (item.get("description") or "").strip() or f"{name} from Mohan Furnitures catalog."
    status = (item.get("status") or "").lower()
    item_type = (item.get("item_type") or "").lower()
    track_inventory = bool(item.get("track_inventory", True))

    raw_stock = item.get("available_for_sale_stock")
    if raw_stock is None:
        raw_stock = item.get("available_stock")
    if raw_stock is None:
        raw_stock = item.get("stock_on_hand", 0.0)

    stock_qty = max(0.0, float(raw_stock or 0.0))
    is_active = status == "active"

    if not is_active:
        in_stock = False
        effective_stock = 0.0
    elif track_inventory and item_type == "inventory":
        in_stock = stock_qty > 0
        effective_stock = stock_qty
    else:
        in_stock = True
        effective_stock = stock_qty

    rate = float(item.get("rate") or item.get("sales_rate") or 0.0)
    gst_rate = _extract_gst_rate(item)
    hsn_code = (item.get("hsn_or_sac") or "").strip() or None

    image_name = (item.get("image_name") or "").strip()
    image_type = (item.get("image_type") or "").strip().lower().lstrip(".")
    if not image_type and image_name and "." in image_name:
        image_type = image_name.rsplit(".", 1)[1].lower()
    if image_type not in {"jpg", "jpeg", "png", "webp"}:
        image_type = "jpeg"

    return {
        "zoho_item_id": zoho_item_id,
        "sku": sku,
        "name": name,
        "category": category_name,
        "description": description,
        "price": rate,
        "gst_rate": gst_rate,
        "hsn_code": hsn_code,
        "stock_qty": effective_stock,
        "in_stock": in_stock,
        "is_active": is_active,
        "has_image": bool(image_name),
        "image_ext": image_type,
        "last_synced_at": datetime.now(timezone.utc),
    }


async def download_zoho_item_image(zoho_item_id: str, ext: str = "jpeg") -> Optional[str]:
    """Downloads item image from Zoho Books and returns its local /static/... URL."""
    STATIC_ZOHO_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{zoho_item_id}.{ext}"
    file_path = STATIC_ZOHO_DIR / filename
    static_url = f"/static/zoho_items/{filename}"

    if file_path.exists() and file_path.stat().st_size > 0:
        return static_url

    token = await zoho_client.get_access_token()
    await zoho_client._pace()  # count image calls against Zoho's rate limits
    url = f"{zoho_client.base_url}/items/{zoho_item_id}/image"
    params = {"organization_id": zoho_client.org_id}
    headers = {"Authorization": f"Zoho-oauthtoken {token}"}

    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        resp = await client.get(url, params=params, headers=headers)
        content_type = (resp.headers.get("content-type") or "").lower()
        if resp.status_code != 200 or "application/json" in content_type or not resp.content:
            return None

        if "png" in content_type:
            filename = f"{zoho_item_id}.png"
        elif "webp" in content_type:
            filename = f"{zoho_item_id}.webp"
        elif "jpeg" in content_type or "jpg" in content_type:
            filename = f"{zoho_item_id}.jpeg"

        file_path = STATIC_ZOHO_DIR / filename
        file_path.write_bytes(resp.content)
        return f"/static/zoho_items/{filename}"


async def fetch_all_zoho_items(per_page: int = 200) -> List[Dict[str, Any]]:
    all_items: List[Dict[str, Any]] = []
    page = 1

    while True:
        res = await zoho_client.request(
            "GET",
            "/items",
            params={"page": page, "per_page": per_page},
        )
        items = res.get("items") or []
        all_items.extend(items)

        page_context = res.get("page_context") or {}
        if not page_context.get("has_more_page"):
            break
        page += 1

    return all_items


def _find_matching_product(
    db: Session, norm: Dict[str, Any]
) -> Tuple[Optional[Product], Optional[ProductVariant]]:
    zoho_id = norm["zoho_item_id"]
    sku = norm["sku"]

    if hasattr(Product, "zoho_item_id") and zoho_id:
        product = db.query(Product).filter(Product.zoho_item_id == zoho_id).first()
        if product:
            return product, None

    if sku:
        product = db.query(Product).filter(Product.product_code == sku).first()
        if product:
            return product, None

        variant = db.query(ProductVariant).filter(ProductVariant.sku == sku).first()
        if variant:
            parent = db.query(Product).filter(Product.id == variant.product_id).first()
            return parent, variant

    return None, None


def _create_product_from_zoho(db: Session, norm: Dict[str, Any], image_url: Optional[str]) -> Product:
    base_code = norm["sku"] or f"ZOHO-{norm['zoho_item_id']}"
    product_code = base_code
    synced_stock_qty = int(norm["stock_qty"])

    if db.query(Product).filter(Product.product_code == product_code).first():
        product_code = f"{base_code}-{norm['zoho_item_id'][-6:]}"

    product = Product(
        zoho_item_id=norm["zoho_item_id"],
        product_code=product_code,
        title=norm["name"],
        category=norm["category"],
        price=norm["price"],
        description=norm["description"],
        image_url=image_url,
        in_stock=norm["in_stock"],
        hidden=False,
        stock_quantity=synced_stock_qty,
        view_images=[image_url] if image_url else [],
        open_door_image=None,
    )
    db.add(product)
    db.flush()
    return product


async def sync_inventory_to_db(db: Session, create_missing: bool = True) -> Dict[str, Any]:
    """Links existing products, updates stock/price, and creates active products from Zoho Books."""
    zoho_items = await fetch_all_zoho_items()
    linked_or_updated_count = 0
    created_count = 0
    images_downloaded_count = 0
    out_of_stock_count = 0
    skipped_inactive_count = 0

    for raw_item in zoho_items:
        norm = _normalize_zoho_item(raw_item)
        if not norm["zoho_item_id"]:
            continue

        product, variant = _find_matching_product(db, norm)

        if not norm["is_active"]:
            if product:
                product.in_stock = False
                product.hidden = True
                product.stock_quantity = 0
                linked_or_updated_count += 1
            if variant:
                variant.stock_quantity = 0
            skipped_inactive_count += 1
            continue

        synced_stock_qty = int(norm["stock_qty"])

        img_url: Optional[str] = None
        if norm["has_image"]:
            try:
                img_url = await download_zoho_item_image(norm["zoho_item_id"], norm["image_ext"])
            except httpx.HTTPError as exc:
                # One bad image must not abort the whole sync.
                logger.warning("Image download failed for item %s: %s", norm["zoho_item_id"], exc)
            if img_url:
                images_downloaded_count += 1

        if not product and not variant:
            if not create_missing:
                continue
            _create_product_from_zoho(db, norm, img_url)
            created_count += 1
        else:
            if product:
                if hasattr(product, "zoho_item_id"):
                    product.zoho_item_id = norm["zoho_item_id"]
                if norm["price"] > 0:
                    product.price = norm["price"]
                product.stock_quantity = synced_stock_qty
                product.in_stock = norm["in_stock"]
                product.hidden = False
                if img_url:
                    product.image_url = img_url
                    # Replace old Zoho paths, keep manually uploaded photos.
                    others = [
                        u for u in (product.view_images or [])
                        if "/static/zoho_items/" not in u
                    ]
                    product.view_images = [img_url, *others]

            if variant:
                variant.stock_quantity = synced_stock_qty
                if norm["price"] > 0:
                    variant.price = norm["price"]
                if product:
                    any_in_stock = (
                        db.query(ProductVariant)
                        .filter(
                            ProductVariant.product_id == product.id,
                            ProductVariant.stock_quantity > 0,
                        )
                        .first()
                        is not None
                    )
                    if not any_in_stock:
                        product.in_stock = norm["in_stock"]

            linked_or_updated_count += 1

        if not norm["in_stock"]:
            out_of_stock_count += 1

    db.commit()

    summary = {
        "total_zoho_items": len(zoho_items),
        "updated_existing": linked_or_updated_count,
        "created_new": created_count,
        "skipped_or_hidden_inactive": skipped_inactive_count,
        "images_synced": images_downloaded_count,
        "out_of_stock": out_of_stock_count,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }
    logger.info("Zoho inventory sync complete: %s", summary)
    return summary


async def get_live_item_stock(zoho_item_id: str) -> Dict[str, Any]:
    res = await zoho_client.request("GET", f"/items/{zoho_item_id}")
    item = res.get("item") or {}
    return _normalize_zoho_item(item)