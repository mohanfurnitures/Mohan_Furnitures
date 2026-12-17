import json
import os
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException

from app.auth import require_permission
from app.db import models

router = APIRouter(prefix="/api/delivery-config", tags=["delivery-config"])

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONFIG_FILE = os.path.join(BASE_DIR, "static", "delivery_config.json")


def _read_config() -> Dict[str, Any]:
    if not os.path.exists(CONFIG_FILE):
        return {}
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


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
