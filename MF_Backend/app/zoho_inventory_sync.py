import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.db.models import Product
from app.zoho_auth import zoho_client

logger = logging.getLogger(__name__)


def _extract_gst_rate(item: Dict[str, Any]) -> float:
    for pref in item.get("item_tax_preferences") or []:
        if pref.get("tax_specification") == "intra" and pref.get("tax_percentage") is not None:
            return float(pref["tax_percentage"])
    tax_pct = item.get("tax_percentage")
    return float(tax_pct) if tax_pct not in (None, "") else 0.0


def _normalize_zoho_item(item: Dict[str, Any]) -> Dict[str, Any]:
    zoho_item_id = str(item.get("item_id", "")).strip()
    sku = (item.get("sku") or "").strip() or None
    name = (item.get("name") or "").strip()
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

    return {
        "zoho_item_id": zoho_item_id,
        "sku": sku,
        "name": name,
        "price": rate,
        "gst_rate": gst_rate,
        "hsn_code": hsn_code,
        "stock_qty": effective_stock,
        "in_stock": in_stock,
        "is_active": is_active,
        "last_synced_at": datetime.now(timezone.utc),
    }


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


def _apply_to_product(product: Any, data: Dict[str, Any]) -> None:
    field_map = {
        "zoho_item_id": data["zoho_item_id"],
        "sku": data["sku"],
        "price": data["price"],
        "gst_rate": data["gst_rate"],
        "hsn_code": data["hsn_code"],
        "stock_qty": data["stock_qty"],
        "in_stock": data["in_stock"],
        "is_active": data["is_active"],
        "last_synced_at": data["last_synced_at"],
    }
    for attr, value in field_map.items():
        if hasattr(product, attr) and value is not None:
            setattr(product, attr, value)


async def sync_inventory_to_db(db: Session) -> Dict[str, Any]:
    zoho_items = await fetch_all_zoho_items()
    updated_count = 0
    unmatched_count = 0
    out_of_stock_count = 0

    for raw_item in zoho_items:
        norm = _normalize_zoho_item(raw_item)
        zoho_id = norm["zoho_item_id"]
        if not zoho_id:
            continue

        product: Optional[Any] = None
        if hasattr(Product, "zoho_item_id"):
            product = db.query(Product).filter(Product.zoho_item_id == zoho_id).first()

        if not product and norm["sku"] and hasattr(Product, "sku"):
            product = db.query(Product).filter(Product.sku == norm["sku"]).first()

        if not product:
            unmatched_count += 1
            logger.debug("Unmatched Zoho item skipped: %s (%s)", norm["name"], norm["sku"])
            continue

        _apply_to_product(product, norm)
        if not norm["in_stock"]:
            out_of_stock_count += 1
        updated_count += 1

    db.commit()

    summary = {
        "total_zoho_items": len(zoho_items),
        "updated": updated_count,
        "out_of_stock": out_of_stock_count,
        "unmatched_zoho_items": unmatched_count,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }
    logger.info("Zoho inventory sync complete: %s", summary)
    return summary


async def get_live_item_stock(zoho_item_id: str) -> Dict[str, Any]:
    res = await zoho_client.request("GET", f"/items/{zoho_item_id}")
    item = res.get("item") or {}
    return _normalize_zoho_item(item)
