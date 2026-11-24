import datetime
import json
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.db import models


def enqueue_zoho_event(
    db: Session,
    *,
    event_type: str,
    entity_type: str,
    entity_id: int,
    payload: Dict[str, Any],
) -> models.ZohoOutboxEvent:
    """
    Adds a Zoho Books sync job to the current database transaction.
    Caller commits the session so order/stock changes and the sync job persist atomically.
    """
    event = models.ZohoOutboxEvent(
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        payload_json=json.dumps(payload),
        status="pending",
        attempts=0,
        next_retry_at=datetime.datetime.utcnow(),
    )
    db.add(event)
    return event