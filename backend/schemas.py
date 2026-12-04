"""Pydantic v2 request, response, and job schemas for VALUATION // ENGINE (PS-09)."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class SaleRecord(BaseModel):
    """Historical smartphone sale record used to fit valuation formulas."""

    id: str = Field(..., description="Unique sale record identifier.")
    label: str = Field(..., description="Human-readable device and tier label.")
    age_months: float = Field(..., description="Device age at sale in months (>= 0).")
    storage_gb: float = Field(..., description="Storage capacity in GB (> 0).")
    sale_price: float = Field(..., description="Observed transaction price in INR (₹, > 0).")
    condition_factor: float = Field(
        default=1.0,
        description="Cosmetic/functional condition multiplier (e.g., 0.65-1.05).",
    )
    battery_pct: float = Field(
        default=90.0,
        description="Battery maximum capacity percentage (0-100).",
    )
    brand: str | None = Field(
        default=None,
        description="Optional smartphone brand display name.",
    )
    model: str | None = Field(
        default=None,
        description="Optional smartphone model display name.",
    )


class PhoneListingInput(BaseModel):
    """Target smartphone listing to appraise."""

    label: str = Field(default="Target Listing", description="Listing name or model label.")
    age_months: float = Field(..., description="Listing age in months (>= 0).")
    storage_gb: float = Field(..., description="Listing storage capacity in GB (> 0).")
    condition_factor: float = Field(
        default=1.0,
        description="Listing condition multiplier (default 1.0).",
    )
    battery_pct: float = Field(
        default=90.0,
        description="Listing battery health percentage (default 90.0).",
    )


class FormulaResult(BaseModel):
    """Output of a single pricing derivation method."""

    method: str = Field(..., description="Formula method display name.")
    formula_str: str = Field(..., description="Readable equation string with fitted weights.")
    estimated_price: float = Field(..., ge=0.0, description="Non-negative estimated price (INR ₹).")
    mae: float = Field(..., ge=0.0, description="Training Mean Absolute Error (INR ₹).")
    coefficients: dict[str, float] = Field(
        default_factory=dict,
        description="Fitted coefficients and hyperparameters.",
    )
    notes: list[str] = Field(
        default_factory=list,
        description="Method-specific diagnostic or fallback notes.",
    )


class ComparisonAnalysis(BaseModel):
    """Agreement and divergence diagnostics comparing Method A and Method B."""

    abs_diff: float = Field(..., ge=0.0, description="Absolute rupee spread |A - B|.")
    pct_diff: float = Field(..., ge=0.0, description="Percentage spread relative to midpoint.")
    agreement_level: Literal["High Agreement", "Moderate Divergence", "Wide Divergence"] = Field(
        ...,
        description="Agreement tier based on percentage divergence thresholds (<=8%, 8-20%, >20%).",
    )
    extrapolation_warnings: list[str] = Field(
        default_factory=list,
        description="Warnings for out-of-range features, small sample count, or outliers.",
    )
    agreement_explanation: str = Field(
        ...,
        description="Plain-English explanation of whether and why both formulas agree or diverge.",
    )
    midpoint_price: float = Field(
        default=0.0,
        ge=0.0,
        description="Mean of Method A and Method B estimated prices.",
    )


class EstimateRequest(BaseModel):
    """Request payload for running dual-method valuation."""

    sales: list[SaleRecord] = Field(default_factory=list)
    listing: PhoneListingInput
    ridge_lambda: float = Field(
        default=1.0,
        ge=0.0,
        description="L2 regularization penalty for Ridge Linear Formula.",
    )


class AttributionBreakdown(BaseModel):
    """Rupee delta contribution of each pricing feature vs. the comp median."""

    base_comp_inr: float = Field(..., description="Median comp anchor price (₹).")
    age_delta_inr: float = Field(..., description="Depreciation delta from age_months (₹, usually negative).")
    storage_delta_inr: float = Field(..., description="Storage capacity premium/discount (₹).")
    condition_delta_inr: float = Field(..., description="Condition factor premium/discount (₹).")
    battery_delta_inr: float = Field(..., description="Battery health premium/discount (₹).")


class EstimateResponse(BaseModel):
    """Complete dual-formula valuation response with validation diagnostics."""

    valid: bool = Field(default=True, description="False if blocking input errors were detected.")
    errors: list[str] = Field(default_factory=list, description="Blocking validation errors.")
    warnings: list[str] = Field(default_factory=list, description="Non-blocking dataset warnings.")
    method_a: FormulaResult | None = None
    method_b: FormulaResult | None = None
    comparison: ComparisonAnalysis | None = None
    sample_count: int = Field(default=0, ge=0)
    ensemble_price: float = Field(default=0.0, ge=0.0, description="Average of Method A and B (₹).")
    price_low: float = Field(default=0.0, ge=0.0, description="80% confidence band lower bound (₹).")
    price_high: float = Field(default=0.0, ge=0.0, description="80% confidence band upper bound (₹).")
    attribution: AttributionBreakdown | None = Field(
        default=None,
        description="Per-feature rupee delta breakdown vs. comp median.",
    )


class ValuationStep(BaseModel):
    """Single stage inside a valuation pipeline job."""

    step_id: str
    name: str
    status: Literal["pending", "running", "completed", "waiting", "failed"]
    detail: str = ""
    duration_ms: int | None = None


class ValuationJob(BaseModel):
    """Tracked valuation run with pipeline steps and optional final payload."""

    id: str
    name: str
    status: Literal["running", "completed", "waiting", "failed"]
    progress: int = Field(default=0, ge=0, le=100)
    created_at: str
    listing: PhoneListingInput
    sales_count: int = Field(default=0, ge=0)
    steps: list[ValuationStep] = Field(default_factory=list)
    result: EstimateResponse | None = None
    error_message: str | None = None
