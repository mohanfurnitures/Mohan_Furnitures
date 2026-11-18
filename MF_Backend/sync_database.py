import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import SessionLocal
from app.db.models import Product

def sync_database_with_files():
    removed_count = 0
    with SessionLocal() as db:
        with db.begin():
            products = db.query(Product).all()

            for product in products:
                if product.image_url:
                    file_path = PROJECT_ROOT / "app" / product.image_url.lstrip("/")
                    if not file_path.is_file():
                        db.delete(product)
                        removed_count += 1

    print(f"Sync complete! Removed {removed_count} database records whose image files were missing.")

if __name__ == "__main__":
    sync_database_with_files()