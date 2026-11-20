import asyncio
from dotenv import load_dotenv

load_dotenv()

from app.zoho_auth import zoho_client


async def test_connection():
    res = await zoho_client.request("GET", "/items", params={"per_page": 2})
    print("Connected! Sample items:", [item["name"] for item in res.get("items", [])])


if __name__ == "__main__":
    asyncio.run(test_connection())