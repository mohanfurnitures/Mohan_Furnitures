import os
from app.db.database import SessionLocal, engine
from app.db import models

models.Base.metadata.create_all(bind=engine)
db = SessionLocal()

STATIC_DIR = "app/static"

def reseed():
    if not os.path.exists(STATIC_DIR):
        print("Static directory not found.")
        return

    valid_extensions = (".jpg", ".jpeg", ".png", ".webp")
    image_files = sorted([f for f in os.listdir(STATIC_DIR) if f.lower().endswith(valid_extensions)])

    print(f"Found {len(image_files)} images to re-seed.")

    for idx, filename in enumerate(image_files, start=1):
        # Determine category based on filename or default
        category = "Pooja Mandir"
        if "Sofa" in filename:
            category = "Sofas"

        product_data = {
            "product_code": f"MF-SKU-{idx:03d}",
            "title": f"Traditional Teak Furnishing - Edition {idx}",
            "category": category,
            "price": 25000.0 + (idx * 1500),
            "description": f"High-grade solid wood furniture piece from the Mohan Furnitures showroom collection.",
            "image_url": f"/static/{filename}",
            "in_stock": True
        }
        db.add(models.Product(**product_data))

    db.commit()
    print("Successfully re-seeded inventory!")
    db.close()

if __name__ == "__main__":
    reseed()