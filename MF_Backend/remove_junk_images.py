import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import SessionLocal
from app.db.models import Product

def cleanup_junk_products():
    db = SessionLocal()
    
    # Fetch all products
    products = db.query(Product).all()
    deleted_count = 0
    
    for p in products:
        title_lower = (p.title or "").lower()
        url_lower = (p.image_url or "").lower()
        
        # Criteria to identify logos, brand headers, or decorative graphics
        is_junk = (
            "logo" in title_lower or 
            "banner" in title_lower or 
            "mohan" in title_lower or
            "img0" in url_lower or  # Often first image stream on a cover page is a logo
            "cover" in title_lower
        )
        
        if is_junk:
            # Optionally remove the physical file from disk
            file_path = os.path.join("app", p.image_url.lstrip("/"))
            if os.path.exists(file_path):
                os.remove(file_path)
                
            db.delete(p)
            deleted_count += 1
            
    db.commit()
    db.close()
    print(f"Successfully cleaned up {deleted_count} logo/banner images from the database.")

if __name__ == "__main__":
    cleanup_junk_products()