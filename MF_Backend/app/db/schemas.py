from typing import List, Optional
from pydantic import BaseModel, Field


class ProductBase(BaseModel):
    title: str
    category: str
    price: float
    mrp: Optional[float] = None
    offer_price: Optional[float] = None
    dimensions: Optional[str] = None
    material: Optional[str] = None
    finishes: List[str] = Field(default_factory=list)
    specifications: List[str] = Field(default_factory=list)
    delivery_timeline: Optional[str] = None
    stock_quantity: Optional[int] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    view_images: List[str] = Field(default_factory=list)
    videos: List[str] = Field(default_factory=list)
    in_stock: bool = True


class ProductCreate(ProductBase):
    pass


class ProductResponse(ProductBase):
    id: int

    class Config:
        from_attributes = True