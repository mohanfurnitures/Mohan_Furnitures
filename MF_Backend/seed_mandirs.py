import os
from app.db.database import SessionLocal, engine
from app.db import models

# Ensure tables are created
models.Base.metadata.create_all(bind=engine)
db = SessionLocal()

STATIC_DIR = "app/static"

def seed_static_mandirs():
    if not os.path.exists(STATIC_DIR):
        print(f"Error: Static directory '{STATIC_DIR}' does not exist.")
        return

    # Get all image files from the static folder
    valid_extensions = (".jpg", ".jpeg", ".png", ".webp")
    image_files = sorted([
        f for f in os.listdir(STATIC_DIR) 
        if f.lower().endswith(valid_extensions)
    ])

    print(f"Found {len(image_files)} image files in {STATIC_DIR}.")

    # Clear existing Pooja Mandir items to prevent duplicates if re-running
    db.query(models.Product).filter(models.Product.category == "Pooja Mandir").delete()
    db.commit()

    seeded_count = 0
    for idx, filename in enumerate(image_files, start=1):
        db_image_url = f"/static/{filename}"
        
        product_data = {
            "title": f"Traditional Teak Pooja Mandir - Edition {idx}",
            "category": "Pooja Mandir",
            "price": 26999.0 + (idx * 1200),  # Varies pricing across items nicely
            "description": f"Handcrafted solid wood pooja mandir designed with intricate traditional detailing. Sourced directly from Mohan Furnitures catalog collection.",
            "image_url": db_image_url,
            "in_stock": True
        }
        
        product = models.Product(**product_data)
        db.add(product)
        seeded_count += 1

    db.commit()
    print(f"Successfully seeded {seeded_count} Pooja Mandirs into PostgreSQL using the team's static images!")
    db.close()

if __name__ == "__main__":
    seed_static_mandirs()