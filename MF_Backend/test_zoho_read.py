import asyncio
from collections import Counter
from app.zoho_auth import zoho_client
from app.zoho_inventory_sync import fetch_all_zoho_items

async def main():
    await zoho_client.get_access_token()
    print("Zoho authentication: SUCCESS")

    items = await fetch_all_zoho_items()
    print("Total Zoho items:", len(items))
    print("Statuses:", Counter(str(x.get("status")) for x in items))
    print("Item types:", Counter(str(x.get("item_type")) for x in items))
    print("Inventory tracking:", Counter(str(x.get("track_inventory")) for x in items))

    print("\nSample item details:")
    for item in items[:5]:
        print({
            "name": item.get("name"),
            "status": item.get("status"),
            "item_type": item.get("item_type"),
            "track_inventory": item.get("track_inventory"),
            "rate": item.get("rate"),
            "sales_rate": item.get("sales_rate"),
        })

asyncio.run(main())
