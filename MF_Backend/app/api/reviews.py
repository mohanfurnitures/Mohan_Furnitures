import os
import time
import httpx
from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["reviews"])

_CACHE = {"ts": 0.0, "data": None}
CACHE_TTL_SECONDS = 6 * 60 * 60  # 6 hours

@router.get("/google-reviews")
async def get_google_reviews(min_rating: int = 4):
    now = time.time()
    if _CACHE["data"] and (now - _CACHE["ts"] < CACHE_TTL_SECONDS):
        return _CACHE["data"]

    api_key = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    place_id = os.getenv("GOOGLE_PLACE_ID", "").strip()
    if not api_key or not place_id:
        return {"rating": None, "userRatingCount": 0, "reviews": [], "source": "unconfigured"}

    url = f"https://places.googleapis.com/v1/places/{place_id}"
    headers = {
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri",
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(url, headers=headers)
        resp.raise_for_status()
        raw = resp.json()

    positive_reviews = []
    for r in raw.get("reviews", []):
        rating = r.get("rating", 0)
        text_obj = r.get("text") or r.get("originalText") or {}
        text = (text_obj.get("text") or "").strip()
        if rating >= min_rating and text:
            author = r.get("authorAttribution") or {}
            positive_reviews.append({
                "authorName": author.get("displayName", "Google Customer"),
                "authorPhoto": author.get("photoUri"),
                "authorUri": author.get("uri"),
                "rating": rating,
                "text": text,
                "relativeTime": r.get("relativePublishTimeDescription", ""),
            })

    payload = {
        "rating": raw.get("rating"),
        "userRatingCount": raw.get("userRatingCount", 0),
        "googleMapsUri": raw.get("googleMapsUri"),
        "reviews": positive_reviews,
        "source": "google_places",
    }
    _CACHE["ts"] = now
    _CACHE["data"] = payload
    return payload