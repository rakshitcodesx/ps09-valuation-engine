"""FastAPI router for the scraping / sales-cache endpoints.

Endpoints
---------
GET  /api/sales           Return current cached scraped sales.
                          Triggers a live scrape if no valid cache exists.
                          Returns HTTP 502 with error detail on scrape failure.
POST /api/sales/refresh   Force a fresh scrape run, regardless of cache age.
                          Accepts an optional JSON body { brand, model } to
                          target the scrape at a specific phone family.
                          Returns HTTP 502 with error detail on scrape failure.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from scraper import ScraperError, get_or_refresh_sales, run_scrape_pipeline

router = APIRouter(prefix="/api/sales", tags=["sales"])


class RefreshRequest(BaseModel):
    """Optional body for POST /api/sales/refresh."""
    brand: str | None = None
    model: str | None = None


def _sales_response(payload: dict[str, Any]) -> dict[str, Any]:
    """Strip internal per-row 'source' field; keep top-level metadata."""
    clean_sales = [
        {k: v for k, v in sale.items() if k != "source"}
        for sale in payload.get("sales", [])
    ]
    return {
        "scraped_at": payload.get("scraped_at"),
        "source": payload.get("source"),
        "record_count": len(clean_sales),
        "sales": clean_sales,
    }


@router.get("")
def get_sales() -> dict[str, Any]:
    """Return cached scraped sales; triggers a live scrape if cache is absent or stale."""
    try:
        payload = get_or_refresh_sales(max_age_seconds=3600)
    except ScraperError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return _sales_response(payload)


@router.post("/refresh")
def refresh_sales(body: RefreshRequest = RefreshRequest()) -> dict[str, Any]:
    """Force a new scrape run and return fresh results.

    Pass { "brand": "Samsung", "model": "Galaxy S25 Ultra" } to target
    the scrape at a specific phone family.
    """
    brand = body.brand.strip() if body.brand else None
    model = body.model.strip() if body.model else None
    try:
        payload = run_scrape_pipeline(brand=brand, model=model)
    except ScraperError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return _sales_response(payload)
