import datetime
import hashlib
import json as _json
import os
import re
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.auth import require_admin_auth, require_permission
from app.db import models
from app.db.database import get_db
from app.payments import (
    create_razorpay_order,
    get_razorpay_key_id,
    verify_razorpay_signature,
    verify_razorpay_webhook_signature,
)
from app.services.zoho_outbox import enqueue_zoho_event

E164_PHONE_RE = re.compile(r"^\+[1-9]\d{6,14}$")
BLOCKED_ADDRESS_PHRASES = (
    "no, street, area, landmark, city",
    "door no, street name",
    "street, area, city",
    "test address",
    "asdf",
    "qwerty",
    "none",
    "nil",
)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DELIVERY_CONFIG_FILE = os.path.join(BASE_DIR, "static", "delivery_config.json")

ZONE_CHARGES: Dict[str, Dict[str, Decimal]] = {
    "zone_a": {"small": Decimal("250.00"), "heavy": Decimal("500.00")},
    "zone_b": {"small": Decimal("350.00"), "heavy": Decimal("700.00")},
    "zone_c": {"small": Decimal("500.00"), "heavy": Decimal("1000.00")},
    "zone_d": {"small": Decimal("750.00"), "heavy": Decimal("1500.00")},
}

HEAVY_CATEGORY_KEYWORDS = (
    "sofa",
    "dining",
    "cot",
    "bed",
    "wardrobe",
    "almirah",
    "cupboard",
    "mandir",
    "pooja",
    "mattress",
    "office",
    "desk",
    "swing",
    "oonjal",
    "jhoola",
)


def round_to_999(amount: Decimal) -> Decimal:
    if amount <= Decimal("0"):
        return Decimal("0.00")
    thousands = ((amount + Decimal("1")) / Decimal("1000")).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )
    snapped = thousands * Decimal("1000") - Decimal("1")
    return max(Decimal("999.00"), snapped).quantize(Decimal("0.01"))


router = APIRouter(prefix="/api/orders", tags=["Order Management"])

OrderStatusType = Literal[
    "Pending",
    "Payment Processing",
    "Paid",
    "Processing",
    "Shipped",
    "Delivered",
    "Cancelled",
    "Refunded",
]

FulfillmentType = Literal["delivery", "pickup"]
DeliveryZoneId = Literal["zone_a", "zone_b", "zone_c", "zone_d", "beyond_35km"]

Q2 = Decimal("0.01")
GST_RATE = Decimal("18.00")
GST_DIVISOR = Decimal("100")
GST_MULTIPLIER = (GST_DIVISOR + GST_RATE) / GST_DIVISOR


def _money(val: Decimal | float | int) -> Decimal:
    return Decimal(str(val)).quantize(Q2, rounding=ROUND_HALF_UP)


def _load_zone_charges() -> Dict[str, Dict[str, Decimal]]:
    charges = {k: dict(v) for k, v in ZONE_CHARGES.items()}
    if not os.path.exists(DELIVERY_CONFIG_FILE):
        return charges
    try:
        with open(DELIVERY_CONFIG_FILE, "r", encoding="utf-8") as f:
            cfg = _json.load(f)
        zones = cfg.get("zones") if isinstance(cfg, dict) else None
        if isinstance(zones, list):
            for z in zones:
                if not isinstance(z, dict):
                    continue
                zid = str(z.get("id") or "").strip().lower()
                if zid in charges:
                    if z.get("smallCharge") is not None:
                        charges[zid]["small"] = _money(z["smallCharge"])
                    if z.get("heavyCharge") is not None:
                        charges[zid]["heavy"] = _money(z["heavyCharge"])
    except Exception:
        pass
    return charges


def _is_heavy_furniture(product: models.Product) -> bool:
    text = " ".join(
        [
            str(getattr(product, "title", "") or ""),
            str(getattr(product, "category", "") or ""),
            str(getattr(product, "description", "") or ""),
        ]
    ).lower()
    return any(kw in text for kw in HEAVY_CATEGORY_KEYWORDS)


def _calculate_delivery_fee(
    fulfillment: FulfillmentType,
    delivery_zone: Optional[DeliveryZoneId],
    computed_items: List[Dict[str, Any]],
) -> Decimal:
    if fulfillment == "pickup":
        return Decimal("0.00")

    if delivery_zone in (None, "beyond_35km"):
        raise HTTPException(
            status_code=400,
            detail=(
                "Online checkout delivery is available only for Chennai Zones A–D "
                "(up to 35 km). Please enquire on WhatsApp for delivery outside these zones "
                "or select Showroom Pickup."
            ),
        )

    zone_charges = _load_zone_charges()
    tier_rates = zone_charges.get(delivery_zone)
    if not tier_rates:
        raise HTTPException(status_code=400, detail="Invalid Chennai delivery zone.")

    has_heavy = any(
        _is_heavy_furniture(entry["product"]) or entry["quantity"] >= 2
        for entry in computed_items
    )
    tier = "heavy" if has_heavy else "small"
    return _money(tier_rates[tier])


def _calculate_totals(subtotal: Decimal, delivery_fee: Decimal):
    raw_gst = _money(subtotal * GST_RATE / GST_DIVISOR)
    raw_product_total = _money(subtotal + raw_gst)
    rounded_product_total = round_to_999(raw_product_total)

    adjusted_subtotal = (rounded_product_total / GST_MULTIPLIER).quantize(
        Q2, rounding=ROUND_HALF_UP
    )
    adjusted_gst = _money(rounded_product_total - adjusted_subtotal)
    delivery = _money(delivery_fee)
    total_amount = _money(rounded_product_total + delivery)

    return adjusted_subtotal, adjusted_gst, rounded_product_total, total_amount


def _order_tax_breakdown(order):
    subtotal = _money(order.subtotal_amount or Decimal("0.00"))
    gst_rate = Decimal(str(order.gst_rate or Decimal("0.00")))
    gst_amount = _money(order.gst_amount or Decimal("0.00"))
    total = _money(order.total_amount)
    product_total = _money(subtotal + gst_amount)
    delivery_fee = max(Decimal("0.00"), _money(total - product_total))

    return {
        "subtotal": float(subtotal),
        "gst_rate": float(gst_rate),
        "gst_amount": float(gst_amount),
        "product_total": float(product_total),
        "delivery_fee": float(delivery_fee),
        "total_amount": float(total),
    }


class CheckoutItemSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    product_id: int
    variant_id: Optional[int] = None
    quantity: int = Field(gt=0)


class CheckoutCreateSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    customer_name: str = Field(..., min_length=2, max_length=120)
    customer_phone: str = Field(..., min_length=8, max_length=20)
    customer_email: Optional[str] = None
    shipping_address: str = Field(..., min_length=15, max_length=500)
    fulfillment: FulfillmentType = "delivery"
    delivery_zone: Optional[DeliveryZoneId] = None
    items: List[CheckoutItemSchema]

    @field_validator("customer_name")
    @classmethod
    def validate_customer_name(cls, v: str) -> str:
        cleaned = re.sub(r"\s+", " ", (v or "").strip())
        if len(cleaned) < 2 or not re.search(r"[A-Za-z]{2,}", cleaned):
            raise ValueError("Please enter a valid customer name.")
        return cleaned

    @field_validator("shipping_address")
    @classmethod
    def validate_shipping_address(cls, v: str) -> str:
        cleaned = re.sub(r"\s+", " ", (v or "").strip())
        if len(cleaned) < 15:
            raise ValueError(
                "Please enter a complete delivery address (house/flat no., street, area, city, and postal code)."
            )
        lower = cleaned.lower()
        if any(
            lower == phrase or lower.startswith("no, street")
            for phrase in BLOCKED_ADDRESS_PHRASES
        ):
            raise ValueError(
                "Please enter your actual delivery address instead of placeholder text."
            )
        words = [w for w in re.split(r"[\s,.-]+", cleaned) if w]
        if (
            len(words) < 3
            or not re.search(r"[A-Za-z]{2,}", cleaned)
            or not re.search(r"\d", cleaned)
        ):
            raise ValueError(
                "Delivery address must include a house/plot number or postal code along with street and city."
            )
        if len(set(cleaned.replace(" ", "").lower())) <= 3:
            raise ValueError("Please enter a genuine delivery address.")
        return cleaned

    @field_validator("customer_phone")
    @classmethod
    def validate_country_code_phone(cls, v: str) -> str:
        raw = (v or "").strip()
        digits = re.sub(r"\D", "", raw)
        cleaned = f"+{digits}" if raw.startswith("+") else digits
        if not cleaned.startswith("+") or not E164_PHONE_RE.match(cleaned):
            raise ValueError(
                "Phone number must include a country code (e.g. +919840012345) and 7 to 15 digits."
            )
        digits_only = cleaned[1:]
        if len(set(digits_only)) == 1 or digits_only.endswith("1234567890"):
            raise ValueError("Please enter a valid contact number.")
        return cleaned


class PaymentVerificationSchema(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class OrderStatusUpdateSchema(BaseModel):
    status: OrderStatusType


def _compute_authoritative_items(db: Session, items: List[CheckoutItemSchema]):
    if not items:
        raise HTTPException(status_code=400, detail="Cart cannot be empty")

    computed = []
    subtotal = Decimal("0.00")

    for item in items:
        product = (
            db.query(models.Product)
            .filter(models.Product.id == item.product_id)
            .first()
        )

        if not product:
            raise HTTPException(
                status_code=404,
                detail=f"Product {item.product_id} not found",
            )

        if product.in_stock is False or product.hidden is True:
            raise HTTPException(
                status_code=400,
                detail=f"{product.title} is currently unavailable",
            )

        variant = None

        if item.variant_id is not None:
            query = db.query(models.ProductVariant).filter(
                models.ProductVariant.id == item.variant_id,
                models.ProductVariant.product_id == product.id,
            )

            if db.bind and db.bind.dialect.name != "sqlite":
                query = query.with_for_update()

            variant = query.first()

            if not variant:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Variant {item.variant_id} does not belong "
                        f"to product {product.id}"
                    ),
                )

            if variant.stock_quantity < item.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for variant SKU: {variant.sku}",
                )

        authoritative_price = _money(
            variant.price
            if variant and variant.price is not None
            else product.price
        )

        if authoritative_price <= Decimal("0.00"):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid catalog price for product {product.id}",
            )

        line_total = _money(authoritative_price * Decimal(item.quantity))
        subtotal = _money(subtotal + line_total)

        computed.append(
            {
                "product": product,
                "variant": variant,
                "quantity": item.quantity,
                "unit_price": authoritative_price,
                "line_total": line_total,
            }
        )

    return computed, subtotal


@router.post("/checkout/initiate")
def initiate_order_checkout(
    payload: CheckoutCreateSchema,
    db: Session = Depends(get_db),
    idempotency_key: Optional[str] = Header(
        default=None,
        alias="Idempotency-Key",
    ),
):
    request_fingerprint = hashlib.sha256(
        _json.dumps(
            payload.model_dump(),
            sort_keys=True,
            default=str,
        ).encode("utf-8")
    ).hexdigest()

    if idempotency_key:
        existing_order = (
            db.query(models.Order)
            .filter(models.Order.idempotency_key == idempotency_key)
            .first()
        )

        if existing_order and existing_order.payment:
            breakdown = _order_tax_breakdown(existing_order)
            rzp_amount_paise = int(
                _money(existing_order.total_amount) * Decimal("100")
            )

            return {
                "order_reference": existing_order.order_reference,
                "razorpay_order_id": existing_order.payment.razorpay_order_id,
                "amount": rzp_amount_paise,
                "currency": "INR",
                "key_id": get_razorpay_key_id(),
                "subtotal": breakdown["subtotal"],
                "gst_rate": breakdown["gst_rate"],
                "gst_amount": breakdown["gst_amount"],
                "product_total": breakdown["product_total"],
                "delivery_fee": breakdown["delivery_fee"],
                "total_amount": breakdown["total_amount"],
                "idempotent_replay": True,
            }

    computed_items, raw_subtotal = _compute_authoritative_items(db, payload.items)
    if raw_subtotal <= Decimal("0.00"):
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    delivery_fee = _calculate_delivery_fee(
        fulfillment=payload.fulfillment,
        delivery_zone=payload.delivery_zone,
        computed_items=computed_items,
    )

    subtotal_amount, gst_amount, rounded_product_total, total_amount = _calculate_totals(
        raw_subtotal, delivery_fee
    )
    if total_amount <= Decimal("0.00"):
        raise HTTPException(status_code=400, detail="Invalid checkout amount")

    customer = (
        db.query(models.Customer)
        .filter(models.Customer.phone == payload.customer_phone)
        .first()
    )

    if not customer:
        customer = models.Customer(
            name=payload.customer_name,
            phone=payload.customer_phone,
            email=payload.customer_email,
            address=payload.shipping_address,
        )
        db.add(customer)
        db.flush()

    now = datetime.datetime.utcnow()
    order_ref = f"MF-ORD-{now.strftime('%Y%m%d')}-{int(now.timestamp())}"

    new_order = models.Order(
        order_reference=order_ref,
        idempotency_key=idempotency_key,
        customer_id=customer.id,
        status="Pending",
        subtotal_amount=subtotal_amount,
        gst_rate=GST_RATE,
        gst_amount=gst_amount,
        total_amount=total_amount,
        shipping_address=payload.shipping_address,
    )

    db.add(new_order)
    db.flush()

    for entry in computed_items:
        order_item = models.OrderItem(
            order_id=new_order.id,
            product_id=entry["product"].id,
            variant_id=entry["variant"].id if entry["variant"] else None,
            quantity=entry["quantity"],
            unit_price=entry["unit_price"],
        )
        db.add(order_item)

    rzp_order = create_razorpay_order(total_amount, receipt=order_ref)

    payment_record = models.Payment(
        order_id=new_order.id,
        razorpay_order_id=rzp_order["id"],
        amount=total_amount,
        status="Created",
    )

    db.add(payment_record)
    db.commit()

    return {
        "order_reference": order_ref,
        "razorpay_order_id": rzp_order["id"],
        "amount": rzp_order["amount"],
        "currency": rzp_order["currency"],
        "key_id": get_razorpay_key_id(),
        "subtotal": float(subtotal_amount),
        "gst_rate": float(GST_RATE),
        "gst_amount": float(gst_amount),
        "product_total": float(rounded_product_total),
        "delivery_fee": float(delivery_fee),
        "delivery_zone": payload.delivery_zone if payload.fulfillment == "delivery" else "pickup",
        "total_amount": float(total_amount),
        "request_fingerprint": request_fingerprint,
    }


@router.post("/checkout/verify")
def verify_and_fulfill_payment(
    payload: PaymentVerificationSchema,
    db: Session = Depends(get_db),
):
    verify_razorpay_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    )

    payment = (
        db.query(models.Payment)
        .filter(models.Payment.razorpay_order_id == payload.razorpay_order_id)
        .first()
    )

    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.status == "Captured":
        return {
            "status": "success",
            "message": "Payment already verified and order fulfilled.",
        }

    order = db.query(models.Order).filter(models.Order.id == payment.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Associated order not found")

    payment.status = "Captured"
    payment.razorpay_payment_id = payload.razorpay_payment_id
    payment.razorpay_signature = payload.razorpay_signature
    order.status = "Paid"

    for item in order.items:
        if item.variant_id:
            query = db.query(models.ProductVariant).filter(
                models.ProductVariant.id == item.variant_id
            )
            if db.bind and db.bind.dialect.name != "sqlite":
                query = query.with_for_update()
            variant = query.first()
            if variant:
                if variant.stock_quantity < item.quantity:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Overselling prevention triggered for SKU {variant.sku}",
                    )
                variant.stock_quantity -= item.quantity

        db.add(
            models.InventoryTransaction(
                product_id=item.product_id,
                variant_id=item.variant_id,
                transaction_type="OUTWARD",
                quantity=item.quantity,
                reference_id=order.order_reference,
                notes=f"Fulfilled via paid order {order.order_reference}",
            )
        )

    if order.customer:
        current_total = _money(order.customer.total_purchase_value or Decimal("0.00"))
        order.customer.total_purchase_value = _money(
            current_total + _money(order.total_amount)
        )

    enqueue_zoho_event(
        db,
        event_type="order.paid",
        entity_type="order",
        entity_id=order.id,
        payload={
            "order_reference": order.order_reference,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount": str(_money(order.total_amount)),
            "subtotal": str(_money(order.subtotal_amount)),
            "gst_rate": str(order.gst_rate),
            "gst_amount": str(_money(order.gst_amount)),
        },
    )

    db.commit()

    return {
        "status": "success",
        "message": "Payment verified, stock updated, and order marked as Paid!",
        "order_reference": order.order_reference,
        **_order_tax_breakdown(order),
    }


@router.get("/")
def get_all_orders(
    db: Session = Depends(get_db),
    admin: models.AdminUser = Depends(require_permission("orders:manage")),
):
    orders = db.query(models.Order).order_by(models.Order.created_at.desc()).all()
    return [
        {
            "id": order.id,
            "order_reference": order.order_reference,
            "customer_name": order.customer.name if order.customer else "Walk-in Guest",
            "customer_phone": order.customer.phone if order.customer else "",
            "status": order.status,
            "subtotal_amount": float(_money(order.subtotal_amount or 0)),
            "gst_rate": float(order.gst_rate or 0),
            "gst_amount": float(_money(order.gst_amount or 0)),
            "total_amount": float(_money(order.total_amount)),
            "shipping_address": order.shipping_address,
            "created_at": order.created_at,
            "items_count": len(order.items),
        }
        for order in orders
    ]


@router.put("/{order_id}/status")
def update_order_status(
    order_id: int,
    status_update: OrderStatusUpdateSchema,
    db: Session = Depends(get_db),
    admin_user: models.AdminUser = Depends(require_permission("orders:manage")),
):
    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    previous_status = order.status
    new_status = status_update.status

    if new_status in ("Cancelled", "Refunded") and new_status != previous_status:
        roles = set(getattr(admin_user, "roles", None) or [])
        permissions = set(getattr(admin_user, "permissions", None) or [])
        if "*" not in permissions and "super_admin" not in roles:
            raise HTTPException(
                status_code=403,
                detail="Cancellations, returns, and refunds are not permitted under store policy.",
            )

    order.status = new_status

    if (
        previous_status in ("Paid", "Processing", "Shipped", "Delivered")
        and new_status in ("Cancelled", "Refunded")
        and previous_status != new_status
    ):
        for item in order.items:
            if item.variant_id:
                variant = (
                    db.query(models.ProductVariant)
                    .filter(models.ProductVariant.id == item.variant_id)
                    .first()
                )
                if variant:
                    variant.stock_quantity += item.quantity

            db.add(
                models.InventoryTransaction(
                    product_id=item.product_id,
                    variant_id=item.variant_id,
                    transaction_type="RETURN",
                    quantity=item.quantity,
                    reference_id=order.order_reference,
                    notes=f"Restored on {new_status} by {admin_user.username}",
                )
            )

    if new_status in ("Cancelled", "Refunded") and previous_status != new_status:
        event_type = "order.cancelled" if new_status == "Cancelled" else "order.refunded"
        enqueue_zoho_event(
            db,
            event_type=event_type,
            entity_type="order",
            entity_id=order.id,
            payload={
                "order_reference": order.order_reference,
                "previous_status": previous_status,
                "new_status": new_status,
            },
        )

    db.commit()

    return {
        "status": "success",
        "order_reference": order.order_reference,
        "new_status": order.status,
    }


def _fulfill_captured_payment(
    db: Session,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: Optional[str] = None,
) -> dict:
    payment = (
        db.query(models.Payment)
        .filter(models.Payment.razorpay_order_id == razorpay_order_id)
        .first()
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.status == "Captured":
        return {
            "status": "success",
            "message": "Payment already verified and order fulfilled.",
        }

    order = db.query(models.Order).filter(models.Order.id == payment.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Associated order not found")

    payment.status = "Captured"
    payment.razorpay_payment_id = razorpay_payment_id
    if razorpay_signature:
        payment.razorpay_signature = razorpay_signature
    order.status = "Paid"

    for item in order.items:
        if item.variant_id:
            query = db.query(models.ProductVariant).filter(
                models.ProductVariant.id == item.variant_id
            )
            if db.bind and db.bind.dialect.name != "sqlite":
                query = query.with_for_update()
            variant = query.first()
            if variant:
                if variant.stock_quantity < item.quantity:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Overselling prevention triggered for SKU {variant.sku}",
                    )
                variant.stock_quantity -= item.quantity

        db.add(
            models.InventoryTransaction(
                product_id=item.product_id,
                variant_id=item.variant_id,
                transaction_type="OUTWARD",
                quantity=item.quantity,
                reference_id=order.order_reference,
                notes=f"Fulfilled via paid order {order.order_reference}",
            )
        )

    if order.customer:
        current_total = _money(order.customer.total_purchase_value or Decimal("0.00"))
        order.customer.total_purchase_value = _money(
            current_total + _money(order.total_amount)
        )

    enqueue_zoho_event(
        db,
        event_type="order.paid",
        entity_type="order",
        entity_id=order.id,
        payload={
            "order_reference": order.order_reference,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount": str(_money(order.total_amount)),
            "subtotal": str(_money(order.subtotal_amount)),
            "gst_rate": str(order.gst_rate),
            "gst_amount": str(_money(order.gst_amount)),
        },
    )

    db.commit()

    return {
        "status": "success",
        "message": "Payment verified, stock updated, and order marked as Paid!",
        "order_reference": order.order_reference,
        **_order_tax_breakdown(order),
    }


@router.post("/webhooks/razorpay")
async def handle_razorpay_webhook(
    request: Request,
    db: Session = Depends(get_db),
    x_razorpay_signature: Optional[str] = Header(
        default=None,
        alias="X-Razorpay-Signature",
    ),
):
    raw_body = await request.body()
    verify_razorpay_webhook_signature(raw_body, x_razorpay_signature or "")

    try:
        event = _json.loads(raw_body.decode("utf-8"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Malformed webhook JSON payload")

    event_name = event.get("event")
    payment_entity = (
        ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    )
    razorpay_order_id = payment_entity.get("order_id")
    razorpay_payment_id = payment_entity.get("id")

    if event_name == "payment.captured" and razorpay_order_id and razorpay_payment_id:
        return _fulfill_captured_payment(db, razorpay_order_id, razorpay_payment_id)

    if event_name == "payment.failed" and razorpay_order_id:
        payment = (
            db.query(models.Payment)
            .filter(models.Payment.razorpay_order_id == razorpay_order_id)
            .first()
        )
        if payment and payment.status not in ("Captured", "Refunded"):
            payment.status = "Failed"
            if razorpay_payment_id:
                payment.razorpay_payment_id = razorpay_payment_id
            db.commit()
        return {"status": "acknowledged", "event": event_name}

    return {"status": "ignored", "event": event_name}