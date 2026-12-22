import json
import os
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException

from app.auth import require_permission
from app.db import models

router = APIRouter(prefix="/api/delivery-config", tags=["delivery-config"])

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONFIG_FILE = os.path.join(BASE_DIR, "static", "delivery_config.json")

DEFAULT_DELIVERY_CONFIG: Dict[str, Any] = {
    "currency": "INR",
    "showroom": {
        "name": "Mohan Furnitures",
        "city": "Chennai",
        "area": "Virugambakkam",
        "pincode": "600092",
    },
    "pickupEnabled": True,
    "pickupLabel": "Showroom Pickup (Virugambakkam)",
    "whatsappNumber": "919080983581",
    "zones": [
        {
            "id": "zone_a",
            "name": "Zone A – Up to 5 km",
            "minKm": 0,
            "maxKm": 5,
            "smallCharge": 250,
            "heavyCharge": 500,
            "etaText": "Same day / 1–2 days",
        },
        {
            "id": "zone_b",
            "name": "Zone B – 5–10 km",
            "minKm": 5,
            "maxKm": 10,
            "smallCharge": 350,
            "heavyCharge": 700,
            "etaText": "1–2 days",
        },
        {
            "id": "zone_c",
            "name": "Zone C – 10–20 km",
            "minKm": 10,
            "maxKm": 20,
            "smallCharge": 500,
            "heavyCharge": 1000,
            "etaText": "2–3 days",
        },
        {
            "id": "zone_d",
            "name": "Zone D – 20–35 km",
            "minKm": 20,
            "maxKm": 35,
            "smallCharge": 750,
            "heavyCharge": 1500,
            "etaText": "2–4 days",
        },
    ],
    "beyondZoneBehavior": "whatsapp_enquiry",
    "handlingTerms": {
        "unloading": "Ground-floor unloading included within serviceable Chennai zones.",
        "upperFloor": "Lift / staircase handling confirmed during dispatch coordination.",
        "installation": "Basic placement included; custom mandir/bed assembly on request.",
    },
}


def _read_config() -> Dict[str, Any]:
    if not os.path.exists(CONFIG_FILE):
        return json.loads(json.dumps(DEFAULT_DELIVERY_CONFIG))
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if not isinstance(data, dict) or not data:
                return json.loads(json.dumps(DEFAULT_DELIVERY_CONFIG))
            merged = json.loads(json.dumps(DEFAULT_DELIVERY_CONFIG))
            merged.update(data)
            return merged
    except Exception:
        return json.loads(json.dumps(DEFAULT_DELIVERY_CONFIG))


def _write_config(payload: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(CONFIG_FILE), exist_ok=True)
    tmp_path = f"{CONFIG_FILE}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, CONFIG_FILE)


@router.get("")
def get_delivery_config() -> Dict[str, Any]:
    return _read_config()


@router.put("")
def update_delivery_config(
    payload: Dict[str, Any],
    admin_user: models.AdminUser = Depends(require_permission("products:write")),
) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Delivery config payload must be a JSON object.")
    _write_config(payload)
    return payload