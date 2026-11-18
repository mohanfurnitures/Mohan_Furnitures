import re
import sys
from pathlib import Path

import pymupdf

PROJECT_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import SessionLocal
from app.db.models import Product

OUTPUT_DIR = PROJECT_ROOT / "app" / "static" / "images" / "products"

CATEGORY_NAMES = (
    ("Golu Storage Boxes", "Golu Storage Boxes"),
    ("Orthopedic Mattress", "Orthopedic Mattress"),
    ("Bar Cabinets", "Bar Cabinets"),
    ("KMS02", "KMS02 Catalogue"),
    ("Pooja Mandir", "Pooja Mandir"),
    ("Queen Cot", "Queen Cot"),
    ("Sofa", "Sofa"),
    ("Golu", "Golu"),
)


def clean_category_name(filename: str) -> str:
    stem = Path(filename).stem
    normalized = " ".join(re.sub(r"[^A-Za-z0-9]+", " ", stem).split())
    cleaned = re.sub(
        r"\b(?:2026|26|MF|Catlogue|Catalogue|Catalog)\b",
        " ",
        normalized,
        flags=re.IGNORECASE,
    )
    cleaned = " ".join(cleaned.split()).strip()

    for name, category in CATEGORY_NAMES:
        if re.search(rf"(?<!\w){re.escape(name)}(?!\w)", cleaned, re.IGNORECASE):
            return category

    return cleaned.title()


def extract_all_catalogs() -> int:
    pdf_files = sorted(
        path
        for path in PROJECT_ROOT.iterdir()
        if path.is_file() and path.suffix.lower() == ".pdf"
    )
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Found {len(pdf_files)} PDF catalog(s) to process.")

    total_extracted = 0
    with SessionLocal() as db:
        with db.begin():
            for pdf_path in pdf_files:
                category = clean_category_name(pdf_path.name)
                print(f"\nProcessing catalog: '{pdf_path.name}' -> Assigned Category: '{category}'")

                safe_prefix = re.sub(r"[^A-Za-z0-9_-]+", "_", pdf_path.stem).strip("_")
                safe_prefix = safe_prefix or "catalog"
                document = pymupdf.open(pdf_path)
                try:
                    for page_num in range(len(document)):
                        page = document[page_num]
                        for img_index, image_info in enumerate(page.get_images(full=True)):
                            xref = image_info[0]
                            image = document.extract_image(xref)
                            extension = re.sub(
                                r"[^A-Za-z0-9]",
                                "",
                                image.get("ext", "").lower(),
                            ) or "bin"
                            image_filename = (
                                f"{safe_prefix}_p{page_num + 1}_img{img_index}_{xref}.{extension}"
                            )
                            image_path = OUTPUT_DIR / image_filename
                            image_path.write_bytes(image["image"])

                            db.add(
                                Product(
                                    title=f"{category} - Page {page_num + 1} #{img_index + 1}",
                                    price=0.00,
                                    category=category,
                                    image_url=f"/static/images/products/{image_filename}",
                                )
                            )
                            total_extracted += 1
                finally:
                    document.close()

    print(
        f"\nDone! Successfully extracted and inserted "
        f"{total_extracted} items into your database."
    )
    return total_extracted


if __name__ == "__main__":
    extract_all_catalogs()
