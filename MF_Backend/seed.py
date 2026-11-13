from app.db.database import SessionLocal, engine
from app.db import models

# Ensure tables exist
models.Base.metadata.create_all(bind=engine)

db = SessionLocal()

official_pooja_mandirs = [
    {
        "title": "PM-002 Teak/Walnut Finish Pooja Mandir",
        "category": "Pooja Mandir",
        "price": 23999.0,
        "description": "Height: 66\", Length: 24\", Breadth: 14\". Premium finish with traditional bells and machine finish edges.",
        "image_url": "/static/pm-002.jpg",
        "in_stock": True
    },
    {
        "title": "PM-003 Teak/Walnut Finish Pooja Mandir",
        "category": "Pooja Mandir",
        "price": 23999.0,
        "description": "Height: 66\", Width: 36\", Depth: 13\". Elegant compact design with built-in lighting and smooth CNC finish.",
        "image_url": "/static/pm-003.jpg",
        "in_stock": True
    },
    {
        "title": "PM-004 Ganesha Etched Glass Mandir",
        "category": "Pooja Mandir",
        "price": 23999.0,
        "description": "Height: 66\", Length: 36\", Breadth: 13\". Features elegant Ganesha glass etching and brass bells.",
        "image_url": "/static/pm-004.jpg",
        "in_stock": True
    },
    {
        "title": "PM-005 Wooden Louvered Panel Mandir",
        "category": "Pooja Mandir",
        "price": 24999.0,
        "description": "Height: 60\", Length: 36\", Breadth: 14\". Features illuminated pyramid top and louvered front doors.",
        "image_url": "/static/pm-005.jpg",
        "in_stock": True
    },
    {
        "title": "PM-006 Grand Teak Mandir",
        "category": "Pooja Mandir",
        "price": 44999.0,
        "description": "Height: 72\", Length: 46\", Breadth: 15\". Large traditional temple structure with spacious storage drawers.",
        "image_url": "/static/pm-006.jpg",
        "in_stock": True
    },
    {
        "title": "PM-007 Tall Heritage Mandir",
        "category": "Pooja Mandir",
        "price": 29999.0,
        "description": "Height: 86\", Length: 36\", Breadth: 14\". Majestic height with detailed woodwork and premium hardware.",
        "image_url": "/static/pm-007.jpg",
        "in_stock": True
    },
    {
        "title": "PM-008 Executive Carved Temple",
        "category": "Pooja Mandir",
        "price": 33999.0,
        "description": "Height: 86\", Length: 36\", Breadth: 14\". Elaborate sacred structure with traditional Kalasam mounts.",
        "image_url": "/static/pm-008.jpg",
        "in_stock": True
    },
    {
        "title": "Classic Carved Dome Temple",
        "category": "Pooja Mandir",
        "price": 74999.0,
        "description": "Height: 65\", Length: 36\", Breadth: 18\". Premium solid build featuring multiple brass bells and heavy storage.",
        "image_url": "/static/pm-dome.jpg",
        "in_stock": True
    },
    {
        "title": "Dual-Tone White & Teak CNC Mandir",
        "category": "Pooja Mandir",
        "price": 27999.0,
        "description": "Height: 72\", Length: 36\", Breadth: 14\". Contemporary white matte doors with rich teak wooden base and drawers.",
        "image_url": "/static/pm-dual.jpg",
        "in_stock": True
    },
    {
        "title": "Royal Floral Inlay Mandir",
        "category": "Pooja Mandir",
        "price": 36999.0,
        "description": "Height: 83\", Length: 36\", Breadth: 17\". Deep walnut finish with intricate floral color inlays and hanging brass bells.",
        "image_url": "/static/pm-floral.jpg",
        "in_stock": True
    },
    {
        "title": "Roll-Up Curtain Traditional Mandir",
        "category": "Pooja Mandir",
        "price": 23999.0,
        "description": "Height: 66\", Length: 36\", Breadth: 16\". Includes traditional sacred deity backdrop scroll curtain and lower drawers.",
        "image_url": "/static/pm-curtain.jpg",
        "in_stock": True
    },
    {
        "title": "Grand Sanctuary Mandir with White Core",
        "category": "Pooja Mandir",
        "price": 129999.0,
        "description": "Height: 85\", Width: 50\", Depth: 27\". Massive showpiece temple with carved teak pillars and pristine white arch interior.",
        "image_url": "/static/pm-sanctuary.jpg",
        "in_stock": True
    }
]

def seed_database():
    print("Seeding official Mohan Furnitures Pooja Mandir catalog...")
    for item in official_pooja_mandirs:
        product = models.Product(**item)
        db.add(product)
    
    db.commit()
    print(f"Successfully seeded {len(official_pooja_mandirs)} authentic Pooja Mandir models into PostgreSQL!")

if __name__ == "__main__":
    seed_database()
    db.close()
