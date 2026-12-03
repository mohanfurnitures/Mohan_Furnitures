import hashlib
import hmac
import os
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional
import razorpay
from fastapi import HTTPException


def _get_required_env(name: str) -> str:
    val = os.getenv(name)
    if not val or "YOUR_" in val:
        if os.getenv("ENV", "").lower() == "test":
            return f"test_{name.lower()}"
        raise RuntimeError(f"Missing required environment variable: {name}")
    return val


def get_razorpay_key_id() -> str:
    return _get_required_env("RAZORPAY_KEY_ID")


def get_razorpay_key_secret() -> str:
    return _get_required_env("RAZORPAY_KEY_SECRET")


def get_razorpay_webhook_secret() -> str:
    return _get_required_env("RAZORPAY_WEBHOOK_SECRET")


def get_razorpay_client() -> razorpay.Client:
    return razorpay.Client(auth=(get_razorpay_key_id(), get_razorpay_key_secret()))


def create_razorpay_order(amount_in_rupees: Decimal | float | int, receipt: Optional[str] = None):
    rupees_dec = Decimal(str(amount_in_rupees))
    if rupees_dec <= Decimal("0"):
        raise HTTPException(status_code=400, detail="Order amount must be greater than zero.")
    amount_in_paise = int((rupees_dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    data = {
        "amount": amount_in_paise,
        "currency": "INR",
        "payment_capture": 1,
    }
    if receipt:
        data["receipt"] = receipt
    client = get_razorpay_client()
    return client.order.create(data=data)


def verify_razorpay_signature(razorpay_order_id: str, razorpay_payment_id: str, razorpay_signature: str) -> bool:
    secret = get_razorpay_key_secret().encode("utf-8")
    msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
    generated_signature = hmac.new(secret, msg, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(generated_signature, razorpay_signature or ""):
        raise HTTPException(status_code=400, detail="Invalid payment signature verification failed.")
    return True


def verify_razorpay_webhook_signature(raw_body: bytes, webhook_signature: str) -> bool:
    secret = get_razorpay_webhook_secret().encode("utf-8")
    expected = hmac.new(secret, raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, webhook_signature or ""):
        raise HTTPException(status_code=401, detail="Invalid Razorpay webhook signature.")
    return True
