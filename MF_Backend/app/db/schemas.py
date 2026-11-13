from pydantic import BaseModel
from typing import Optional

class ProductBase(BaseModel):
    title: str
    category: str
    price: float
    description: Optional[str] = None
    image_url: Optional[str] = None
    in_stock: bool = True

class ProductCreate(ProductBase):
    pass

class ProductResponse(ProductBase):
    id: int

    class Config:
        from_attributes = True