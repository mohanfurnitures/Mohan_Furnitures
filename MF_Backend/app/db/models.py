from sqlalchemy import Boolean, Column, Float, Integer, JSON, String
from app.db.database import Base

class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    product_code = Column(String, unique=True, index=True, nullable=True)
    title = Column(String, index=True)
    category = Column(String, index=True)
    price = Column(Float)
    description = Column(String)
    image_url = Column(String)
    in_stock = Column(Boolean, default=True)
    view_images = Column(JSON, default=list)
    open_door_image = Column(String, nullable=True)