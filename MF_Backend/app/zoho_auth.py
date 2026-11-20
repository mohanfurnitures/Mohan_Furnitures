import os
import time
import asyncio
import httpx
from typing import Dict, Any, Optional


class ZohoBooksClient:
    def __init__(self):
        self.client_id = os.getenv("ZOHO_CLIENT_ID")
        self.client_secret = os.getenv("ZOHO_CLIENT_SECRET")
        self.refresh_token = os.getenv("ZOHO_REFRESH_TOKEN")
        self.org_id = os.getenv("ZOHO_ORG_ID")
        self.accounts_url = os.getenv("ZOHO_ACCOUNTS_URL", "https://accounts.zoho.in")
        self.base_url = os.getenv("ZOHO_BOOKS_BASE_URL", "https://www.zohoapis.in/books/v3")

        self._access_token: Optional[str] = None
        self._expires_at: float = 0.0
        self._lock = asyncio.Lock()

    async def get_access_token(self, force_refresh: bool = False) -> str:
        """Returns a valid access token, refreshing it if expired or missing."""
        async with self._lock:
            # Refresh if forced or within 5 minutes (300s) of expiry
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
    ) -> Dict[str, Any]:
        """Makes an authenticated request to Zoho Books API v3."""
        token = await self.get_access_token()
        url = f"{self.base_url}/{endpoint.lstrip('/')}"

        query_params = {"organization_id": self.org_id}
        if params:
            query_params.update(params)

        headers = {
            # Zoho Books requires 'Zoho-oauthtoken', NOT 'Bearer'
            "Authorization": f"Zoho-oauthtoken {token}",
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.request(
                method=method,
                url=url,
                params=query_params,
                json=json_data,
                headers=headers,
            )

            # Retry once if token was invalidated early
            if response.status_code == 401:
                token = await self.get_access_token(force_refresh=True)
                headers["Authorization"] = f"Zoho-oauthtoken {token}"
                response = await client.request(
                    method=method,
                    url=url,
                    params=query_params,
                    json=json_data,
                    headers=headers,
                )

            response.raise_for_status()
            return response.json()


# Singleton instance to import across your FastAPI routers & background workers
zoho_client = ZohoBooksClient()