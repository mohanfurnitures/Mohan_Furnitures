Here is a comprehensive `README.md` tailored to the **Mohan Furnitures** (including **Conch & Chakra**) full-stack platform based on the architecture, integrations, security controls, and workflows built across `MF_Backend` and `MF_Frontend`.

```markdown
# Mohan Furnitures & Conch & Chakra — E-Commerce & Operations Platform

Full-stack e-commerce storefront and administrative operations platform for **Mohan Furnitures** (including its **Conch & Chakra** brand and physical showroom operations in Virugambakkam). Built with **FastAPI**, **SQLAlchemy**, **Alembic**, and **PostgreSQL** on the backend (`MF_Backend`), and **React 19** + **Vite 8** on the frontend (`MF_Frontend`), integrated with **Zoho Books** inventory synchronization and **Razorpay** payments.

---

## Key Capabilities & Business Rules

* **Storefront & Product Experience**
  * Displays active catalog items synced from **Zoho Books** (`status == "active"`), filtering out inactive items (`hidden = True`) from public storefront responses.
  * Interactive 360-degree product viewer (`ProductViewer`) and multi-image / open-and-closed door image slots (such as Pooja Mandir views) managed via the admin catalog.
* **Strict Final-Sale Policy**
  * All orders follow a **No Cancellations, No Returns, and No Refunds** policy across storefront checkout and order workflows.
  * Exceptional cancellations or refunds are restricted to `super_admin` overrides with explicit RBAC enforcement.
* **Zoho Books & Outbox Synchronization**
  * Pulls Zoho Books items into PostgreSQL with `Decimal` monetary precision, SKU collision guards, rate-paced image downloads, and active-status visibility mapping (`product.hidden = not norm["is_active"]`).
  * Uses an outbox worker (`app/services/zoho_outbox_worker.py`) and stock reservation locks to keep inventory and order states consistent.
* **Payments & Security Hardening**
  * Razorpay order creation and idempotent webhook verification (`POST /api/orders/webhooks/razorpay`).
  * Argon2id password hashing, strict `JWT_SECRET_KEY` configuration, RBAC permission dependencies, upload path traversal guards, and `401`/`403` session handling in the admin UI.

---

## Repository Layout

```text
Mohan Furnitures/
├── MF_Backend/
│   ├── app/
│   │   ├── api/                 # FastAPI routers (products, inventory, orders, reports, zoho sync)
│   │   ├── db/                  # SQLAlchemy models, database session setup, Alembic migrations
│   │   ├── services/            # Outbox worker and background/integration services
│   │   ├── zoho_inventory_sync.py
│   │   └── main.py              # FastAPI app, middleware, static mounts, endpoints
│   ├── alembic/                 # Database schema migrations
│   ├── .env                     # Local environment variables (do not commit)
│   └── venv/                    # Python virtual environment
└── MF_Frontend/
    ├── src/
    │   ├── api/                 # Axios client & interceptors (401/403 handling)
    │   ├── components/          # Storefront, ProductViewer, AdminDashboard, AdminLogin
    │   └── App.jsx
    └── vite.config.js

```

---

## Prerequisites

* **Python 3.12+** (tested in local `venv` with Python 3.15)
* **Node.js & npm** (for React 19 + Vite 8)
* **PostgreSQL** database (local or hosted, e.g., Render)
* **Zoho Books** API credentials and **Razorpay** API/webhook credentials

---

## Environment Configuration

Configure `MF_Backend/.env` before starting the API server or running sync scripts. Never commit secrets or `.env` files to version control.

| Variable | Purpose | Required |
| --- | --- | --- |
| `ENV` | Runtime environment (`development`, `test`, or `production`) | Yes |
| `DATABASE_URL` | PostgreSQL connection string (`postgresql+psycopg2://...` or `postgresql://...`) | Yes |
| `JWT_SECRET_KEY` | High-entropy secret key used to sign/verify JWT tokens | Yes |
| `ZOHO_*` | Zoho Books OAuth / organization / inventory API credentials | For Zoho sync |
| `RAZORPAY_KEY_ID` | Razorpay public key ID | For checkout |
| `RAZORPAY_KEY_SECRET` | Razorpay secret key | For payment verification |
| `RAZORPAY_WEBHOOK_SECRET` | Secret used to verify Razorpay webhook signatures | For webhooks |
| `ALLOWED_ORIGINS` | Comma-separated allowed CORS frontend origins | Recommended in prod |

---

## Local Development Setup

### 1. Backend (`MF_Backend`)

```bash
cd "/Users/saisaharsh/Desktop/Mohan Furnitures/MF_Backend"
source venv/bin/activate
set -a && source .env && set +a

# Apply database migrations
alembic upgrade head

# Start FastAPI server (adjust module path if needed)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

```

### 2. Frontend (`MF_Frontend`)

```bash
cd "/Users/saisaharsh/Desktop/Mohan Furnitures/MF_Frontend"
npm install
npm run dev

```

By default, Vite serves the frontend on `http://localhost:5173/`.

---

## Zoho Inventory Sync & Verification

Run `sync_inventory_to_db` with environment variables loaded to synchronize Zoho Books items, update stock and pricing, download item images, and set `hidden = True` on inactive items:

```bash
cd "/Users/saisaharsh/Desktop/Mohan Furnitures/MF_Backend"
source venv/bin/activate
set -a && source .env && set +a

python3 - <<'EOF'
import asyncio
from app.db.database import SessionLocal
from app.zoho_inventory_sync import sync_inventory_to_db

async def main():
    db = SessionLocal()
    try:
        summary = await sync_inventory_to_db(db, create_missing=True)
        print("Sync summary:", summary)
    finally:
        db.close()

asyncio.run(main())
EOF

```

### Quick Health & Catalog Sanity Check

```bash
python3 - <<'EOF'
import os
os.environ.setdefault("ENV", "test")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-for-smoke-check")

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)
res = client.get("/api/products")
print("GET /api/products ->", res.status_code)
EOF

```

---

## Pre-Production Checklist

* [ ] Set `ENV=production` and a strong, unique `JWT_SECRET_KEY` on the host (e.g., Render).
* [ ] Restrict CORS origins and disable interactive API docs (`/docs`, `/redoc`) in production if not needed.
* [ ] Verify `/static` mount paths and upload directories align so product and Zoho item images resolve with HTTP `200`.
* [ ] Confirm Razorpay live keys/webhooks and Zoho Books tokens are active and tested end-to-end.
* [ ] Verify final-sale terms (**No Cancellations, Returns, or Refunds**) are visible at checkout and enforced on order endpoints.
* [ ] Upload open-door and closed-door Pooja Mandir images in the Admin catalog and verify `ProductViewer` rendering.
