import logging
import os
import time

import httpx
from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["reviews"])
logger = logging.getLogger(__name__)

_CACHE = {"ts": 0.0, "data": None}
CACHE_TTL_SECONDS = 6 * 60 * 60
MIN_RATING = 4


def _empty(source):
    return {"rating": None, "userRatingCount": 0, "reviews": [], "source": source}


@router.get("/google-reviews")
async def get_google_reviews():
    """Positive (4+ star) reviews. Google returns at most 5 reviews per place."""
    if _CACHE["data"] and time.time() - _CACHE["ts"] < CACHE_TTL_SECONDS:
        return _CACHE["data"]
    api_key = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    place_id = os.getenv("GOOGLE_PLACE_ID", "").strip()
    if not api_key or not place_id:
        return _empty("unconfigured")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"https://places.googleapis.com/v1/places/{place_id}",
                headers={"X-Goog-Api-Key": api_key,
                         "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri"})
            resp.raise_for_status()
            raw = resp.json()
    except (httpx.HTTPError, ValueError):
        logger.warning("Google reviews request failed")
        return _CACHE["data"] or _empty("unavailable")
    reviews = []
    for r in raw.get("reviews", []):
        text = ((r.get("text") or r.get("originalText") or {}).get("text") or "").strip()
        if r.get("rating", 0) >= MIN_RATING and text:
            author = r.get("authorAttribution") or {}
            reviews.append({"authorName": author.get("displayName", "Google Customer"),
                            "authorPhoto": author.get("photoUri"),
                            "authorUri": author.get("uri"), "rating": r["rating"], "text": text,
                            "relativeTime": r.get("relativePublishTimeDescription", "")})
    _CACHE["data"] = {"rating": raw.get("rating"),
                      "userRatingCount": raw.get("userRatingCount", 0),
                      "googleMapsUri": raw.get("googleMapsUri"),
                      "reviews": reviews, "source": "google_places"}
    _CACHE["ts"] = time.time()
    return _CACHE["data"]
