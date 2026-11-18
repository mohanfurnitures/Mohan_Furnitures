import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import SessionLocal
from app.db.models import Product

def align_product_categories():
    updated_count = 0
    with SessionLocal() as db:
        with db.begin():
            products = db.query(Product).all()

            for product in products:
                cat_lower = (product.category or "").lower()

                if "pooja" in cat_lower:
                    category = "Pooja Mandir"
                elif "sofa" in cat_lower:
                    category = "Sofas"
                elif "cot" in cat_lower or "queen" in cat_lower:
                    category = "Cots & Beds"
                elif "mattress" in cat_lower:
                    category = "Orthopedic Mattress"
                elif "golu" in cat_lower:
                    category = "Golu & Storage"
                elif "bar" in cat_lower or "kms02" in cat_lower:
                    category = "Bar Cabinets"
                else:
                    continue

                if product.category != category:
                    product.category = category
                    updated_count += 1

    print(f"Successfully aligned categories for {updated_count} products!")

if __name__ == "__main__":
    align_product_categories()