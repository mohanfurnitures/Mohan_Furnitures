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

    missing_prices = [
        item for item in qualifying
        if item.get("rate") is None or float(item.get("rate") or 0) <= 0
    ]

    print("Qualifying products:", len(qualifying))
    print("Products with missing/zero prices:", len(missing_prices))

    for item in missing_prices:
        print(
            item.get("name"),
            "| SKU:", item.get("sku"),
            "| Rate:", item.get("rate"),
            "| Zoho ID:", item.get("item_id")
        )

asyncio.run(main())
