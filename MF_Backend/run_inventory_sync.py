import asyncio
from dotenv import load_dotenv

load_dotenv()

from app.db.database import SessionLocal
from app.zoho_inventory_sync import sync_inventory_to_db


async def main():
    db = SessionLocal()
    try:
        summary = await sync_inventory_to_db(db)
        print("Sync summary:", summary)
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())