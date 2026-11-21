import asyncio
import logging
import sys
from dotenv import load_dotenv

load_dotenv()

from app.db.database import SessionLocal
from app.zoho_inventory_sync import sync_inventory_to_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("zoho_sync_runner")


async def main():
    db = SessionLocal()
    try:
        summary = await sync_inventory_to_db(db)
        logger.info("Sync summary: %s", summary)
    except Exception:
        logger.exception("Inventory sync failed")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception:
        sys.exit(1)