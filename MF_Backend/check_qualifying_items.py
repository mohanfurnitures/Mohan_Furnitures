import asyncio
from app.zoho_inventory_sync import fetch_all_zoho_items

async def main():
    items = await fetch_all_zoho_items()

    qualifying = [
        item for item in items
        if str(item.get("status", "")).lower() == "active"
        and str(item.get("item_type", "")).lower() == "inventory"
        and item.get("track_inventory") is True
    ]

    print("Total Zoho items:", len(items))
    print("Qualifying active inventory products:", len(qualifying))
    print("\nFirst 15 qualifying products:")

    for item in qualifying[:15]:
        print(
            item.get("name"),
            "| Price:", item.get("rate"),
            "| SKU:", item.get("sku"),
            "| Zoho ID:", item.get("item_id")
        )

asyncio.run(main())
