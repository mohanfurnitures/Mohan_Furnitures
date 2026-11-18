import os
import sys
import pymupdf

# Add 'app' directory to Python's path so we can import from core
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), 'app')))

from core.database import SessionLocal
from core.models import Product

BACKEND_DIR = "."  
OUTPUT_DIR = "app/static/images/products"  

os.makedirs(OUTPUT_DIR, exist_ok=True)

def extract_all_catalogs():
    db = SessionLocal()
    total_extracted = 0

    pdf_files = [f for f in os.listdir(BACKEND_DIR) if f.lower().endswith('.pdf')]
    print(f"Found {len(pdf_files)} PDF catalog(s) to process.")

    for pdf_file in pdf_files:
        pdf_path = os.path.join(BACKEND_DIR, pdf_file)
        category = clean_category_name(pdf_file)
        print(f"\nProcessing catalog: '{pdf_file}' -> Assigned Category: '{category}'")

        doc = pymupdf.open(pdf_path)
        
        for page_num in range(len(doc)):
            page = doc[page_num]
            image_list = page.get_images(full=True)

            for img_index, img in enumerate(image_list):
                xref = img[0]
                base_image = doc.extract_image(xref)
                image_bytes = base_image["image"]
                image_ext = base_image["ext"]
                
                safe_prefix = ''.join(c if c.isalnum() else '_' for c in os.path.splitext(pdf_file)[0])
                image_filename = f"{safe_prefix}_p{page_num + 1}_img{img_index}_{xref}.{image_ext}"
                image_path = os.path.join(OUTPUT_DIR, image_filename)
                
                with open(image_path, "wb") as f:
                    f.write(image_bytes)
                
                relative_url = f"/static/images/products/{image_filename}"
                title = f"{category} - Page {page_num + 1} #{img_index + 1}"
                price = 0.00  

                new_product = Product(
                    title=title,
                    price=price,
                    image_url=relative_url,
                    category=category
                )
                db.add(new_product)
                total_extracted += 1

    db.commit()
    db.close()
    print(f"\nDone! Successfully extracted and inserted {total_extracted} items into your database.")

def clean_category_name(filename):
    name = os.path.splitext(filename)[0]
    for word in ['.pdf', '-26', '2026', 'Catlogue', 'Catalog', '(1)', '(2)', 'MF']:
        name = name.replace(word, '')
    
    cleaned = " ".join(name.split()).strip(' _()')
    mappings = {
        "Golu": "Golu",
        "Sofa": "Sofa",
        "Bar cabinets": "Bar Cabinets",
        "KMS02": "KMS02 Catalogue",
        "Orthopedic mattress": "Orthopedic Mattress",
        "Golu Storage Boxes": "Golu Storage Boxes",
        "Pooja Mandir": "Pooja Mandir",
        "Queen Cot": "Queen Cot"
    }
    for key, val in mappings.items():
        if key.lower() in cleaned.lower():
            return val
    return cleaned

if __name__ == "__main__":
    extract_all_catalogs()
