import asyncio
import json
from dotenv import load_dotenv

load_dotenv()

from app.zoho_auth import zoho_client


async def inspect_first_item():
    # 1. List items to get the first item's ID
    list_res = await zoho_client.request("GET", "/items", params={"per_page": 1})
    items = list_res.get("items", [])
    if not items:
        print("No items found in Zoho Books.")
        return

    item_id = items[0]["item_id"]

    # 2. Fetch full item details (list endpoints sometimes omit or trim fields)
    detail_res = await zoho_client.request("GET", f"/items/{item_id}")
    print(json.dumps(detail_res.get("item", detail_res), indent=2))


if __name__ == "__main__":
    asyncio.run(inspect_first_item())