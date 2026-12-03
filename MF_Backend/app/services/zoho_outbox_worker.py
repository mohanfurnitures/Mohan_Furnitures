import re
import hashlib
import datetime
import json
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.db import models
from app.zoho_auth import ZohoRateLimitError, zoho_client

logger = logging.getLogger(__name__)

STALE_PROCESSING_SECONDS = 300


async def _find_existing_payment_by_ref(
    reference_number: str,
    contact_id: str,
    expected_amount: float,
    invoice_id: Optional[str] = None,
) -> Optional[str]:
    for page in range(1, 21):
        res = await zoho_client.request(
            "GET",
            "/customerpayments",
            params={
                "reference_number": reference_number,
                "customer_id": contact_id,
                "page": page,
                "per_page": 200,
            },
        )

        payments = res.get("customer_payments") or []
        for payment in payments:
            if not isinstance(payment, dict):
                continue
            if str(payment.get("reference_number") or "").strip() != reference_number.strip():
                continue
            payment_customer_id = payment.get("customer_id")
            if payment_customer_id is not None and str(payment_customer_id) != str(contact_id):
                continue
            if payment.get("amount") is not None:
                try:
                    amount_matches = (
                        abs(float(payment["amount"]) - float(expected_amount)) <= 0.01
                    )
                    if not amount_matches:
                        continue
                except (TypeError, ValueError):
                    continue
            invoices = payment.get("invoices")
            if isinstance(invoices, list) and invoices and invoice_id is not None:
                if not any(
                    isinstance(invoice, dict)
                    and str(invoice.get("invoice_id")) == str(invoice_id)
                    for invoice in invoices
                ):
                    continue

            payment_id = payment.get("payment_id")
            if payment_id:
                return str(payment_id)

        page_context = res.get("page_context") or {}
        if not page_context.get("has_more_page"):
            break

    return None


async def _ensure_zoho_contact(db: Session, customer: Optional[models.Customer]) -> str:
    if customer and customer.zoho_contact_id:
        return customer.zoho_contact_id

    if customer and customer.phone:
        lookup = await zoho_client.request(
            "GET",
            "/contacts",
            params={"phone": customer.phone},
        )
        contacts = lookup.get("contacts") or []
        if contacts:
            contact_id = str(contacts[0]["contact_id"])
            customer.zoho_contact_id = contact_id
            db.flush()
            return contact_id

    contact_payload: Dict[str, Any] = {
        "contact_name": (customer.name if customer and customer.name else "Walk-in Customer"),
        "contact_type": "customer",
    }
    if customer and customer.phone:
        contact_payload["phone"] = customer.phone
    if customer and customer.email:
        contact_payload["email"] = customer.email
    if customer and customer.address:
        contact_payload["billing_address"] = {"address": customer.address}

    created = await zoho_client.request("POST", "/contacts", json_data=contact_payload)
    contact_obj = created.get("contact") or {}
    contact_id = str(contact_obj.get("contact_id") or "")
    if not contact_id:
        raise RuntimeError(f"Zoho contact creation returned no contact_id: {created}")

    if customer:
        customer.zoho_contact_id = contact_id
        db.flush()
    return contact_id


def _format_zoho_invoice_number(raw_value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9/-]", "", raw_value or "")
    if not cleaned:
        cleaned = "INV"
    if len(cleaned) <= 16:
        return cleaned
    suffix = hashlib.sha1(raw_value.encode("utf-8")).hexdigest()[:5].upper()
    return f"{cleaned[:10]}-{suffix}"


async def _find_existing_invoice_by_ref(order_reference: str) -> Optional[str]:
    res = await zoho_client.request(
        "GET",
        "/invoices",
        params={"reference_number": order_reference},
    )
    invoices = res.get("invoices") or []
    if invoices:
        return str(invoices[0]["invoice_id"])
    return None


async def _find_existing_inventory_adjustment_by_ref(
    reference_number: str,
    item_id: Optional[str] = None,
) -> Optional[str]:
    for page in range(1, 21):
        res = await zoho_client.request(
            "GET",
            "/inventoryadjustments",
            params={
                "reference_number": reference_number,
                "page": page,
                "per_page": 200,
            },
        )

        adjustments = res.get("inventory_adjustments") or []
        for adjustment in adjustments:
            if not isinstance(adjustment, dict):
                continue
            if (
                str(adjustment.get("reference_number") or "").strip()
                != reference_number.strip()
            ):
                continue

            line_items = adjustment.get("line_items")
            if item_id is not None and line_items is not None:
                if not isinstance(line_items, list) or not any(
                    isinstance(line_item, dict)
                    and str(line_item.get("item_id")) == str(item_id)
                    for line_item in line_items
                ):
                    continue

            adjustment_id = (
                adjustment.get("inventory_adjustment_id")
                or adjustment.get("adjustment_id")
            )
            if adjustment_id:
                return str(adjustment_id)

        page_context = res.get("page_context") or {}
        if not page_context.get("has_more_page"):
            break

    return None


def _build_invoice_line_items(db: Session, order: models.Order) -> List[Dict[str, Any]]:
    line_items: List[Dict[str, Any]] = []
    for item in order.items:
        product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
        variant = (
            db.query(models.ProductVariant)
            .filter(models.ProductVariant.id == item.variant_id)
            .first()
            if item.variant_id
            else None
        )

        entry: Dict[str, Any] = {
            "name": (product.title if product else f"Item #{item.product_id}"),
            "description": (
                f"SKU: {variant.sku}" if variant and variant.sku else (product.product_code or "")
            ),
            "rate": float(item.unit_price),
            "quantity": int(item.quantity),
        }
        if product and product.zoho_item_id:
            entry["item_id"] = product.zoho_item_id
        line_items.append(entry)
    return line_items


async def _ensure_zoho_invoice(
    db: Session,
    order: models.Order,
    contact_id: str,
    payment: Optional[models.Payment],
) -> str:
    if order.zoho_invoice_id:
        return order.zoho_invoice_id

    existing_id = await _find_existing_invoice_by_ref(order.order_reference)
    if existing_id:
        order.zoho_invoice_id = existing_id
        if order.invoice and not order.invoice.zoho_invoice_id:
            order.invoice.zoho_invoice_id = existing_id
        db.flush()
        return existing_id

    notes_parts = [f"Website Order: {order.order_reference}"]
    if order.shipping_address:
        notes_parts.append(f"Shipping Address: {order.shipping_address}")
    if payment and payment.razorpay_payment_id:
        notes_parts.append(f"Razorpay Payment ID: {payment.razorpay_payment_id}")

    local_invoice = getattr(order, "invoice", None)
    raw_invoice_number = (
        getattr(local_invoice, "invoice_number", None) or order.order_reference
    )
    invoice_number = _format_zoho_invoice_number(str(raw_invoice_number or ""))
    invoice_payload = {
        "customer_id": contact_id,
        "invoice_number": invoice_number,
        "reference_number": order.order_reference,
        "line_items": _build_invoice_line_items(db, order),
        "notes": " | ".join(notes_parts),
    }

    created = await zoho_client.request("POST", "/invoices", json_data=invoice_payload)
    invoice_obj = created.get("invoice") or {}
    invoice_id = str(invoice_obj.get("invoice_id") or "")
    if not invoice_id:
        raise RuntimeError(f"Zoho invoice creation returned no invoice_id: {created}")

    order.zoho_invoice_id = invoice_id
    if order.invoice:
        order.invoice.zoho_invoice_id = invoice_id
    db.flush()
    return invoice_id


async def _ensure_zoho_payment(
    db: Session,
    order: models.Order,
    payment: Optional[models.Payment],
    contact_id: str,
    invoice_id: str,
) -> Optional[str]:
    if not payment or payment.status != "Captured":
        return None
    if payment.zoho_payment_id:
        return payment.zoho_payment_id
    reference_number = payment.razorpay_payment_id or order.order_reference

    payment_query = db.query(models.Payment).filter(models.Payment.id == payment.id)
    try:
        payment_query = payment_query.with_for_update()
    except (AttributeError, NotImplementedError):
        pass
    payment = payment_query.populate_existing().first()
    if not payment or payment.status != "Captured":
        return None
    if payment.zoho_payment_id:
        return payment.zoho_payment_id

    existing_id = await _find_existing_payment_by_ref(
        reference_number,
        contact_id,
        float(payment.amount),
        invoice_id,
    )

    if existing_id:
        payment.zoho_payment_id = existing_id
        db.flush()
        return existing_id

    payment_payload: Dict[str, Any] = {
        "customer_id": contact_id,
        "payment_mode": "Razorpay",
        "amount": float(payment.amount),
        "reference_number": reference_number,
        "invoices": [
            {
                "invoice_id": invoice_id,
                "amount_applied": float(payment.amount),
            }
        ],
    }

    created = await zoho_client.request(
        "POST",
        "/customerpayments",
        json_data=payment_payload,
    )
    payment_obj = created.get("payment") or {}
    zoho_payment_id = str(payment_obj.get("payment_id") or "")
    if not zoho_payment_id:
        raise RuntimeError(f"Zoho payment recording returned no payment_id: {created}")

    payment.zoho_payment_id = zoho_payment_id
    db.flush()
    return zoho_payment_id


def _recover_stale_processing_events(
    db: Session,
    now: datetime.datetime,
    stale_seconds: int = STALE_PROCESSING_SECONDS,
) -> int:
    stale_before = now - datetime.timedelta(seconds=stale_seconds)
    stale_events_query = db.query(models.ZohoOutboxEvent).filter(
        models.ZohoOutboxEvent.status == "processing",
        models.ZohoOutboxEvent.processing_started_at.isnot(None),
        models.ZohoOutboxEvent.processing_started_at <= stale_before,
    )
    try:
        stale_events_query = stale_events_query.with_for_update(skip_locked=True)
    except (AttributeError, NotImplementedError, TypeError):
        pass

    stale_events = stale_events_query.all()
    for event in stale_events:
        event.processing_started_at = None
        event.last_error = f"Recovered stale processing lease after {stale_seconds} seconds."
        if event.attempts >= event.max_attempts:
            event.status = "failed"
        else:
            event.status = "pending"
            event.next_retry_at = now

    return len(stale_events)


async def process_single_outbox_event(db: Session, event: models.ZohoOutboxEvent) -> None:
    now = datetime.datetime.utcnow()
    event_id = event.id

    try:
        if event.entity_type == "order":
            order = db.query(models.Order).filter(models.Order.id == event.entity_id).first()
            if not order:
                event.status = "synced"
                event.processing_started_at = None
                event.processed_at = now
                db.commit()
                return

            if event.event_type == "order.paid":
                contact_id = await _ensure_zoho_contact(db, order.customer)
                invoice_id = await _ensure_zoho_invoice(db, order, contact_id, order.payment)
                await _ensure_zoho_payment(db, order, order.payment, contact_id, invoice_id)

                order.zoho_sync_status = "synced"
                order.zoho_sync_error = None
                order.zoho_synced_at = now

            elif event.event_type == "order.cancelled":
                invoice_id = order.zoho_invoice_id or await _find_existing_invoice_by_ref(
                    order.order_reference
                )
                if invoice_id:
                    order.zoho_invoice_id = invoice_id
                    try:
                        await zoho_client.request(
                            "POST",
                            f"/invoices/{invoice_id}/status/void",
                        )
                    except Exception as void_exc:
                        if "already void" not in str(void_exc).lower():
                            raise
                order.zoho_sync_status = "synced"
                order.zoho_sync_error = None
                order.zoho_synced_at = now

            elif event.event_type == "order.refunded":
                refund_data = json.loads(event.payload_json or "{}")
                refund_amount = refund_data.get("refund_amount")
                if refund_amount is None:
                    refund_amount = (
                        order.payment.amount if order.payment else order.total_amount
                    )

                if (
                    order.payment
                    and order.payment.zoho_payment_id
                    and order.payment.status != "Refunded"
                ):
                    try:
                        await zoho_client.request(
                            "POST",
                            f"/customerpayments/{order.payment.zoho_payment_id}/refunds",
                            json_data={
                                "amount": float(refund_amount),
                                "date": now.strftime("%Y-%m-%d"),
                                "reason": f"Refund for {order.order_reference}",
                            },
                        )
                    except Exception as ref_exc:
                        if "already refunded" not in str(ref_exc).lower():
                            raise
                    order.payment.status = "Refunded"
                elif not (order.payment and order.payment.zoho_payment_id):
                    invoice_id = order.zoho_invoice_id or await _find_existing_invoice_by_ref(
                        order.order_reference
                    )
                    if invoice_id:
                        order.zoho_invoice_id = invoice_id
                        try:
                            await zoho_client.request(
                                "POST",
                                f"/invoices/{invoice_id}/status/void",
                            )
                        except Exception as void_exc:
                            if "already void" not in str(void_exc).lower():
                                raise

                order.zoho_sync_status = "synced"
                order.zoho_sync_error = None
                order.zoho_synced_at = now

        elif event.event_type == "stock.adjusted":
            data = json.loads(event.payload_json or "{}")
            zoho_item_id = data.get("zoho_item_id")
            if not zoho_item_id and data.get("product_id"):
                product = (
                    db.query(models.Product)
                    .filter(models.Product.id == data["product_id"])
                    .first()
                )
                if product and product.zoho_item_id:
                    zoho_item_id = product.zoho_item_id
            if zoho_item_id:
                reference_number = (
                    f"MF-ADJ-{data.get('transaction_id') or event.entity_id}"
                )
                if (
                    data.get("new_stock") is not None
                    and data.get("previous_stock") is not None
                ):
                    quantity_adjusted = (
                        float(data["new_stock"]) - float(data["previous_stock"])
                    )
                elif data.get("quantity") is not None:
                    quantity_adjusted = (
                        -abs(float(data["quantity"]))
                        if data.get("transaction_type") in ("OUTWARD", "DAMAGED")
                        else float(data["quantity"])
                    )
                else:
                    quantity_adjusted = float(data["new_stock"])

                existing_id = await _find_existing_inventory_adjustment_by_ref(
                    reference_number,
                    item_id=str(zoho_item_id),
                )
                if existing_id:
                    logger.info(
                        "Found existing Zoho inventory adjustment %s for %s; skipping creation",
                        existing_id,
                        reference_number,
                    )
                else:
                    # Zoho Inventory/Books stock adjustments use /inventoryadjustments
                    # when item tracking is enabled; keep local transaction recorded even
                    # if an item is non-inventory or service-typed in Zoho.
                    adj_payload = {
                        "date": now.strftime("%Y-%m-%d"),
                        "reference_number": reference_number,
                        "reason": (
                            data.get("notes")
                            or f"ERP {data.get('transaction_type')} #{event.entity_id}"
                        )[:100],
                        "description": (
                            f"Ref: {data.get('reference_id') or event.entity_id} | "
                            f"SKU: {data.get('sku') or ''}"
                        ),
                        "line_items": [
                            {
                                "item_id": str(zoho_item_id),
                                "quantity_adjusted": quantity_adjusted,
                            }
                        ],
                    }
                    await zoho_client.request(
                        "POST",
                        "/inventoryadjustments",
                        params={"adjustment_type": "quantity"},
                        json_data=adj_payload,
                    )

        event.status = "synced"
        event.processing_started_at = None
        event.last_error = None
        event.processed_at = now
        db.commit()

    except ZohoRateLimitError as exc:
        db.rollback()
        event = db.query(models.ZohoOutboxEvent).filter(models.ZohoOutboxEvent.id == event_id).first()
        if event:
            event.processing_started_at = None
            event.last_error = str(exc)
            event.next_retry_at = now + datetime.timedelta(seconds=max(10.0, exc.retry_after))
            event.status = "failed" if event.attempts >= event.max_attempts else "pending"
            db.commit()
        logger.warning(
            "Rate-limited while syncing Zoho event %s: %s",
            event_id,
            exc,
        )

    except Exception as exc:
        db.rollback()
        event = db.query(models.ZohoOutboxEvent).filter(models.ZohoOutboxEvent.id == event_id).first()
        if event:
            event.processing_started_at = None
            backoff_seconds = min(3600, (2 ** event.attempts) * 15)
            event.last_error = str(exc)[:1000]
            event.next_retry_at = now + datetime.timedelta(seconds=backoff_seconds)
            event.status = "failed" if event.attempts >= event.max_attempts else "pending"
            if event.entity_type == "order":
                order = db.query(models.Order).filter(models.Order.id == event.entity_id).first()
                if order:
                    order.zoho_sync_status = "failed" if event.status == "failed" else "pending"
                    order.zoho_sync_error = event.last_error
            db.commit()
        logger.exception("Failed processing Zoho outbox event %s", event_id)


async def drain_zoho_outbox(
    db: Session,
    batch_size: int = 25
) -> Dict[str, int]:
    now = datetime.datetime.utcnow()

    try:
        recovered_count = _recover_stale_processing_events(db, now)
        if recovered_count:
            db.flush()
        db.commit()
    except Exception:
        db.rollback()
        raise

    claimed = 0
    processed = 0

    while claimed < batch_size:
        try:
            event = (
                db.query(models.ZohoOutboxEvent)
                .filter(
                    models.ZohoOutboxEvent.status == "pending",
                    models.ZohoOutboxEvent.next_retry_at <= now,
                )
                .order_by(
                    models.ZohoOutboxEvent.created_at.asc(),
                    models.ZohoOutboxEvent.id.asc(),
                )
                .with_for_update(skip_locked=True)
                .first()
            )
            if not event:
                db.commit()
                break

            event_id = event.id
            event.status = "processing"
            event.processing_started_at = now
            event.attempts += 1
            # Persist this event's claim before making the Zoho request.
            db.commit()
        except Exception:
            db.rollback()
            raise

        claimed += 1
        event = (
            db.query(models.ZohoOutboxEvent)
            .filter(models.ZohoOutboxEvent.id == event_id)
            .first()
        )

        if event and event.status == "processing":
            await process_single_outbox_event(db, event)
            processed += 1
            event = (
                db.query(models.ZohoOutboxEvent)
                .filter(models.ZohoOutboxEvent.id == event_id)
                .populate_existing()
                .first()
            )
            error = (event.last_error or "").lower() if event else ""
            if (
                event
                and event.status == "pending"
                and event.next_retry_at is not None
                and event.next_retry_at > now
                and ("rate limit" in error or "rate-limit" in error or "quota" in error)
            ):
                break

    return {
        "claimed": claimed,
        "processed": processed,
    }