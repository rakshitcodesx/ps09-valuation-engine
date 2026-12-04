import os
from typing import Any
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from estimator import evaluate_valuation, validate_inputs
from sales_router import router as sales_router
from schemas import EstimateRequest, EstimateResponse

# Ensure data directory exists
os.makedirs("data", exist_ok=True)

app = FastAPI(title="VALUATION // ENGINE API (PS-09)")

# CORS configuration: read from env or use defaults
CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*").split(",")
CORS_ORIGINS = [origin.strip() for origin in CORS_ORIGINS]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(sales_router)

DEFAULT_PAST_SALES: list[dict[str, Any]] = [
    {
        "id": "SALE-001",
        "label": "iPhone 15 128GB (Mint)",
        "age_months": 3,
        "storage_gb": 128,
        "sale_price": 61500,
        "condition_factor": 1.0,
        "battery_pct": 98,
    },
    {
        "id": "SALE-002",
        "label": "iPhone 15 256GB (Mint)",
        "age_months": 5,
        "storage_gb": 256,
        "sale_price": 68000,
        "condition_factor": 0.98,
        "battery_pct": 96,
    },
    {
        "id": "SALE-003",
        "label": "iPhone 15 128GB (Good)",
        "age_months": 8,
        "storage_gb": 128,
        "sale_price": 52500,
        "condition_factor": 0.92,
        "battery_pct": 93,
    },
    {
        "id": "SALE-004",
        "label": "iPhone 15 512GB (Mint)",
        "age_months": 10,
        "storage_gb": 512,
        "sale_price": 66500,
        "condition_factor": 0.99,
        "battery_pct": 94,
    },
    {
        "id": "SALE-005",
        "label": "iPhone 15 256GB (Fair)",
        "age_months": 12,
        "storage_gb": 256,
        "sale_price": 47500,
        "condition_factor": 0.85,
        "battery_pct": 88,
    },
    {
        "id": "SALE-006",
        "label": "iPhone 14 256GB (Good)",
        "age_months": 16,
        "storage_gb": 256,
        "sale_price": 42500,
        "condition_factor": 0.9,
        "battery_pct": 87,
    },
    {
        "id": "SALE-007",
        "label": "iPhone 14 128GB (Fair)",
        "age_months": 19,
        "storage_gb": 128,
        "sale_price": 32500,
        "condition_factor": 0.8,
        "battery_pct": 83,
    },
    {
        "id": "SALE-008",
        "label": "iPhone 14 512GB (Good)",
        "age_months": 22,
        "storage_gb": 512,
        "sale_price": 41500,
        "condition_factor": 0.91,
        "battery_pct": 86,
    },
    {
        "id": "SALE-009",
        "label": "iPhone 13 128GB (Good)",
        "age_months": 26,
        "storage_gb": 128,
        "sale_price": 28500,
        "condition_factor": 0.88,
        "battery_pct": 82,
    },
    {
        "id": "SALE-010",
        "label": "iPhone 12 128GB (Damaged)",
        "age_months": 32,
        "storage_gb": 128,
        "sale_price": 14500,
        "condition_factor": 0.55,
        "battery_pct": 76,
    },
]


def _build_default_presets() -> dict[str, dict[str, Any]]:
    """Build structured sample presets computed via estimator.py."""
    preset_defs = {
        "tight_agreement": {
            "id": "tight_agreement",
            "name": "In-Range (Tight Agreement)",
            "description": (
                "Mid-life 256GB listing inside historical bounds where linear and "
                "log-depreciation curves align."
            ),
            "sales": DEFAULT_PAST_SALES,
            "listing": {
                "label": "iPhone 15 256GB (Good)",
                "age_months": 11,
                "storage_gb": 256,
                "condition_factor": 0.91,
                "battery_pct": 91,
            },
        },
        "wide_divergence": {
            "id": "wide_divergence",
            "name": "Aged Tail (Wide Divergence)",
            "description": (
                "44-month worn listing where constant-slope Ridge Linear drops steeply "
                "while exponential decay tapers."
            ),
            "sales": DEFAULT_PAST_SALES,
            "listing": {
                "label": "iPhone 12 128GB (Aged)",
                "age_months": 44,
                "storage_gb": 128,
                "condition_factor": 0.65,
                "battery_pct": 74,
            },
        },
        "extrapolation_edge": {
            "id": "extrapolation_edge",
            "name": "1TB Extrapolation Edge",
            "description": (
                "Out-of-bounds 1024GB storage and 38-month age triggering dual-axis "
                "extrapolation warnings."
            ),
            "sales": DEFAULT_PAST_SALES,
            "listing": {
                "label": "iPhone 15 Pro 1TB (Mint)",
                "age_months": 38,
                "storage_gb": 1024,
                "condition_factor": 0.96,
                "battery_pct": 92,
            },
        },
        "invalid_input_demo": {
            "id": "invalid_input_demo",
            "name": "Invalid Input Guard",
            "description": (
                "Demonstrates blocking validation errors for negative age, zero storage, "
                "battery > 100%, and negative sale price."
            ),
            "sales": [
                {
                    "id": "BAD-001",
                    "label": "Corrupted Sale Record",
                    "age_months": 10,
                    "storage_gb": 128,
                    "sale_price": -5500,
                    "condition_factor": 0.9,
                    "battery_pct": 85,
                },
                *DEFAULT_PAST_SALES[:3],
            ],
            "listing": {
                "label": "Malformed Target Listing",
                "age_months": -4,
                "storage_gb": 0,
                "condition_factor": 1.0,
                "battery_pct": 118,
            },
        },
    }

    presets: dict[str, dict[str, Any]] = {}
    for key, cfg in preset_defs.items():
        res = EstimateResponse.model_validate(
            evaluate_valuation(cfg["sales"], cfg["listing"])
        ).model_dump()
        presets[key] = {**cfg, "result": res}
    return presets


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "mode": "live"}


@app.get("/api/defaults")
def get_defaults() -> dict[str, Any]:
    """Return default INR historical sales and sample presets."""
    presets = _build_default_presets()
    return {
        "mode": "live",
        "currency": "INR",
        "sales": DEFAULT_PAST_SALES,
        "presets": presets,
    }


@app.post("/api/estimate", response_model=EstimateResponse)
def estimate_listing(request: EstimateRequest) -> EstimateResponse:
    """Validate inputs and compute Method A, Method B, and agreement diagnostics."""
    validation = validate_inputs(request.sales, request.listing)
    if validation["errors"]:
        return EstimateResponse(
            valid=False,
            errors=validation["errors"],
            warnings=validation["warnings"],
            method_a=None,
            method_b=None,
            comparison=None,
            sample_count=len(request.sales),
        )

    result = evaluate_valuation(
        request.sales,
        request.listing,
        ridge_lambda=request.ridge_lambda,
    )
    return EstimateResponse.model_validate(result)


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
