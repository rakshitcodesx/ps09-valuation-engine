"""FastAPI router for the scraping / sales-cache endpoints.

Endpoints
---------
GET  /api/sales           Return current cached scraped sales.
                          Accepts optional query params: brand, model
                          Triggers a live scrape if no valid cache exists.
                          Returns HTTP 502 with error detail on scrape failure.
POST /api/sales/refresh   Force a fresh scrape run, regardless of cache age.
                          Accepts an optional JSON body { brand, model } to
                          target the scrape at a specific phone family.
                          Returns HTTP 502 with error detail on scrape failure.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from scraper import ScraperError, get_or_refresh_sales, run_scrape_pipeline

router = APIRouter(prefix="/api/sales", tags=["sales"])


class RefreshRequest(BaseModel):
    """Optional body for POST /api/sales/refresh."""
    brand: str | None = None
    model: str | None = None


def _sales_response(payload: dict[str, Any], filtered_count: int | None = None) -> dict[str, Any]:
    """Strip internal per-row 'source' field; keep top-level metadata.
    
    If filtered_count is provided, include it as a separate field for
    tracking how many records match the filter vs total cached records.
    """
    clean_sales = [
        {k: v for k, v in sale.items() if k != "source"}
        for sale in payload.get("sales", [])
    ]
    response = {
        "scraped_at": payload.get("scraped_at"),
        "source": payload.get("source"),
        "record_count": len(clean_sales),
        "sales": clean_sales,
    }
    if filtered_count is not None:
        response["total_cached"] = len(clean_sales)
        response["record_count"] = filtered_count
    return response


def _filter_by_brand_model(
    sales: list[dict[str, Any]],
    brand: str | None,
    model: str | None,
) -> list[dict[str, Any]]:
    """Filter sales records by optional brand and/or model.

    When both *brand* and *model* are supplied, returns exact matches when at
    least 3 comps exist; otherwise falls back to all comps for *brand* (with
    exact model comps ordered first) so regressions have enough support.
    """
    if not brand and not model:
        return sales

    if brand and model:
        exact = [
            sale for sale in sales
            if sale.get("brand") == brand and sale.get("model") == model
        ]
        if len(exact) >= 3:
            return exact
        brand_others = [
            sale for sale in sales
            if sale.get("brand") == brand and sale.get("model") != model
        ]
        return exact + brand_others

    if brand:
        return [sale for sale in sales if sale.get("brand") == brand]

    return [sale for sale in sales if sale.get("model") == model]


def _filtered_sales_response(
    payload: dict[str, Any],
    brand: str | None,
    model: str | None,
) -> dict[str, Any]:
    """Build API response filtered by optional brand/model while reporting total_cached."""
    all_sales = payload.get("sales", [])
    filtered_sales = _filter_by_brand_model(all_sales, brand, model)

    response = _sales_response(payload)
    response["sales"] = [
        {k: v for k, v in sale.items() if k != "source"}
        for sale in filtered_sales
    ]
    response["record_count"] = len(filtered_sales)
    if brand or model:
        response["total_cached"] = len(all_sales)
    return response


@router.get("")
def get_sales(
    brand: str | None = Query(None),
    model: str | None = Query(None),
) -> dict[str, Any]:
    """Return cached scraped sales, optionally filtered by brand and/or model.
    
    Query params:
      ?brand=Apple (iPhone)&model=iPhone 18 Pro Max
      ?brand=Samsung
      ?model=Galaxy S25 Ultra (rarely used alone)
    
    Falls back to brand-level comps when fewer than 3 exact model comps exist.
    """
    try:
        payload = get_or_refresh_sales(max_age_seconds=3600)
    except ScraperError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    
    brand_param = brand.strip() if brand else None
    model_param = model.strip() if model else None
    return _filtered_sales_response(payload, brand_param, model_param)


@router.post("/refresh")
def refresh_sales(body: RefreshRequest = RefreshRequest()) -> dict[str, Any]:
    """Force a new scrape run and return fresh results.

    Pass { "brand": "Samsung", "model": "Galaxy S25 Ultra" } to target
    the scrape at a specific phone family and merge into the cache.
    """
    brand = body.brand.strip() if body.brand else None
    model = body.model.strip() if body.model else None
    try:
        payload = run_scrape_pipeline(brand=brand, model=model)
    except ScraperError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return _filtered_sales_response(payload, brand, model)
