import asyncio
import datetime
import os
import random
import time
from typing import Any, Dict, Optional

import httpx

from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")

class ZohoRateLimitError(RuntimeError):
    def __init__(self, message: str, retry_after: float = 15.0):
        super().__init__(message)
        self.retry_after = retry_after


class ZohoBooksClient:
    def __init__(self, daily_call_limit: int = 1900):
        self.client_id = (os.getenv("ZOHO_CLIENT_ID") or "").strip()
        self.client_secret = (os.getenv("ZOHO_CLIENT_SECRET") or "").strip()
        self.refresh_token = (os.getenv("ZOHO_REFRESH_TOKEN") or "").strip()
        self.org_id = (os.getenv("ZOHO_ORG_ID") or "").strip()
        self.accounts_url = (
            os.getenv("ZOHO_ACCOUNTS_URL") or "https://accounts.zoho.in"
        ).rstrip("/")
        self.base_url = (
            os.getenv("ZOHO_BOOKS_BASE_URL") or "https://www.zohoapis.in/books/v3"
        ).rstrip("/")

        # ~90 req/min max pace (safely under Zoho's 100 req/min per-org limit)
        self.min_request_interval = float(os.getenv("ZOHO_MIN_REQUEST_INTERVAL", "0.67"))
        self._last_request_at: float = 0.0
        self._pace_lock = asyncio.Lock()
        self.daily_call_limit = daily_call_limit
        self._daily_call_date: Optional[datetime.date] = None
        self._daily_call_count = 0

        self._access_token: Optional[str] = None
        self._expires_at: float = 0.0
        self._token_lock = asyncio.Lock()

    def _validate_config(self) -> None:
        missing = [
            name
            for name, val in [
                ("ZOHO_CLIENT_ID", self.client_id),
                ("ZOHO_CLIENT_SECRET", self.client_secret),
                ("ZOHO_REFRESH_TOKEN", self.refresh_token),
                ("ZOHO_ORG_ID", self.org_id),
            ]
            if not val
        ]
        if missing:
            raise RuntimeError(
                f"Missing required Zoho Books environment variables: {', '.join(missing)}"
            )

    def _check_daily_call_budget(self, now: datetime.datetime) -> None:
        today = now.date()
        if self._daily_call_date != today:
            self._daily_call_date = today
            self._daily_call_count = 0

        if self._daily_call_count >= self.daily_call_limit:
            next_day = datetime.datetime.combine(
                today + datetime.timedelta(days=1),
                datetime.time.min,
                tzinfo=now.tzinfo,
            )
            retry_after = max(1.0, (next_day - now).total_seconds())
            raise ZohoRateLimitError(
                f"Zoho daily API call quota exceeded ({self.daily_call_limit} calls)",
                retry_after=retry_after,
            )

    async def _pace(self) -> None:
        async with self._pace_lock:
            self._check_daily_call_budget(datetime.datetime.now(datetime.timezone.utc))
            now = time.monotonic()
            elapsed = now - self._last_request_at
            if elapsed < self.min_request_interval:
                await asyncio.sleep(self.min_request_interval - elapsed)
            self._check_daily_call_budget(datetime.datetime.now(datetime.timezone.utc))
            self._last_request_at = time.monotonic()
            self._daily_call_count += 1

    async def get_access_token(self, force_refresh: bool = False) -> str:
        """Returns a valid access token, refreshing it if expired or missing."""
        self._validate_config()
        async with self._token_lock:
            if (
                not force_refresh
                and self._access_token
                and time.time() < (self._expires_at - 300)
            ):
                return self._access_token

            token_url = f"{self.accounts_url}/oauth/v2/token"
            payload = {
                "refresh_token": self.refresh_token,
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "grant_type": "refresh_token",
            }

            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.post(token_url, data=payload)
                response.raise_for_status()
                data = response.json()

            if "access_token" not in data:
                raise RuntimeError(f"Zoho OAuth refresh failed: {data}")

            self._access_token = data["access_token"]
            expires_in = int(data.get("expires_in", 3600))
            self._expires_at = time.time() + expires_in
            return self._access_token

    async def request(
        self,
        method: str,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        json_data: Optional[Dict[str, Any]] = None,
        max_retries: int = 4,
    ) -> Dict[str, Any]:
        """Makes an authenticated Zoho Books API v3 call with pacing and retry/backoff."""
        token = await self.get_access_token()
        url = f"{self.base_url}/{endpoint.lstrip('/')}"

        query_params: Dict[str, Any] = {"organization_id": self.org_id}
        if params:
            query_params.update(params)

        headers = {
            # Zoho Books requires 'Zoho-oauthtoken', NOT 'Bearer'
            "Authorization": f"Zoho-oauthtoken {token}",
            "Content-Type": "application/json",
        }

        for attempt in range(max_retries + 1):
            await self._pace()

            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.request(
                    method=method,
                    url=url,
                    params=query_params,
                    json=json_data,
                    headers=headers,
                )

            if response.status_code == 401 and attempt < max_retries:
                token = await self.get_access_token(force_refresh=True)
                headers["Authorization"] = f"Zoho-oauthtoken {token}"
                continue

            if response.status_code == 429:
                retry_after_header = response.headers.get("Retry-After")
                try:
                    retry_after = float(retry_after_header) if retry_after_header else 15.0
                except ValueError:
                    retry_after = 15.0
                delay = max(retry_after, (2**attempt) * 2.0) + random.uniform(0.2, 1.0)
                if attempt < max_retries:
                    await asyncio.sleep(delay)
                    continue
                raise ZohoRateLimitError(
                    f"Zoho rate limit (429) on {method} {endpoint}",
                    retry_after=delay,
                )

            if response.status_code >= 500 and attempt < max_retries:
                delay = (2**attempt) * 1.5 + random.uniform(0.1, 0.5)
                await asyncio.sleep(delay)
                continue

            if response.is_error:
                detail = ""
                try:
                    error_json = response.json()
                except ValueError:
                    response_text = (response.text or "").strip()
                    if response_text:
                        detail = f" [{response_text[:300]}]"
                else:
                    if isinstance(error_json, dict):
                        code = error_json.get("code")
                        message = error_json.get("message")
                        if code is not None or message:
                            detail = f" [Zoho code={code}: {message}]"
                        else:
                            detail = f" [{error_json}]"
                    else:
                        response_text = (response.text or "").strip()
                        if response_text:
                            detail = f" [{response_text[:300]}]"

                try:
                    response.raise_for_status()
                except httpx.HTTPStatusError as exc:
                    raise httpx.HTTPStatusError(
                        f"{exc}{detail}",
                        request=exc.request,
                        response=exc.response,
                    ) from exc

            return response.json()


zoho_client = ZohoBooksClient()


async def get_valid_access_token(force_refresh: bool = False) -> str:
    """Backward-compatible wrapper around zoho_client.get_access_token()."""
    return await zoho_client.get_access_token(force_refresh=force_refresh)