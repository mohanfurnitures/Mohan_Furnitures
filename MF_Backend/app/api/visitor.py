from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import datetime

from app.db.database import get_db
from app.db import models
from app.auth import require_permission

router = APIRouter(prefix="/api/visitor", tags=["Visitor Intelligence"])

class ConsentSchema(BaseModel):
    session_uuid: str
    analytics_consent: bool = False
    marketing_consent: bool = False

class TrackEventSchema(BaseModel):
    session_uuid: str
    event_type: str  # PAGE_VIEW, PRODUCT_VIEW, ADD_TO_CART, CHECKOUT_INITIATED
    event_data: Optional[dict] = {}
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None

@router.post("/consent")
def record_cookie_consent(payload: ConsentSchema, db: Session = Depends(get_db)):
    consent = db.query(models.CookieConsent).filter(models.CookieConsent.session_uuid == payload.session_uuid).first()
    if not consent:
        consent = models.CookieConsent(
            session_uuid=payload.session_uuid,
            analytics_consent=payload.analytics_consent,
            marketing_consent=payload.marketing_consent
        )
        db.add(consent)
    else:
        consent.analytics_consent = payload.analytics_consent
        consent.marketing_consent = payload.marketing_consent
        consent.updated_at = datetime.datetime.utcnow()
    
    db.commit()
    return {"status": "success", "message": "Cookie preferences saved successfully"}

@router.post("/track")
def track_visitor_event(payload: TrackEventSchema, db: Session = Depends(get_db)):
    # Check if consent allows analytics tracking
    consent = db.query(models.CookieConsent).filter(models.CookieConsent.session_uuid == payload.session_uuid).first()
    if consent and not consent.analytics_consent:
        return {"status": "skipped", "message": "Tracking skipped due to user cookie consent preferences."}

    # Find or create visitor session
    session = db.query(models.VisitorSession).filter(models.VisitorSession.session_uuid == payload.session_uuid).first()
    if not session:
        session = models.VisitorSession(
            session_uuid=payload.session_uuid,
            ip_address=payload.ip_address,
            user_agent=payload.user_agent,
            started_at=datetime.datetime.utcnow()
        )
        db.add(session)
        db.commit()
        db.refresh(session)

    # Record event
    event = models.VisitorEvent(
        session_id=session.id,
        event_type=payload.event_type,
        event_data=payload.event_data,
        timestamp=datetime.datetime.utcnow()
    )
    db.add(event)

    # Flag abandoned cart if checkout initiated but not completed
    if payload.event_type == "CHECKOUT_INITIATED":
        session.is_abandoned_cart = True

    db.commit()
    return {"status": "success", "event_id": event.id}

@router.get("/analytics")
def get_visitor_analytics(db: Session = Depends(get_db), _: models.AdminUser = Depends(require_permission("analytics:read"))):
    total_sessions = db.query(models.VisitorSession).count()
    active_visitors = db.query(models.VisitorSession).filter(
        models.VisitorSession.started_at >= datetime.datetime.utcnow() - datetime.timedelta(minutes=30)
    ).count()
    abandoned_carts = db.query(models.VisitorSession).filter(models.VisitorSession.is_abandoned_cart == True).count()
    
    events = db.query(models.VisitorEvent).all()
    product_views = {}
    for ev in events:
        if ev.event_type == "PRODUCT_VIEW" and ev.event_data and "product_title" in ev.event_data:
            title = ev.event_data["product_title"]
            product_views[title] = product_views.get(title, 0) + 1

    return {
        "total_sessions": total_sessions,
        "active_visitors": active_visitors,
        "abandoned_carts": abandoned_carts,
        "top_viewed_products": sorted(product_views.items(), key=lambda x: x[1], reverse=True)[:5]
    }