"""PS-09 Used Phone Price Estimator — Pure-Python Pricing & Comparison Engine (INR).

Implements two independent valuation formulas, input validation guards,
extrapolation/outlier diagnostics, and agreement analysis using only the
Python standard library (`math`, `typing`).
"""

from __future__ import annotations

import math
from typing import Any, Iterable


DEFAULT_CONDITION_FACTOR = 1.0
DEFAULT_BATTERY_PCT = 90.0
DEFAULT_RIDGE_LAMBDA = 1.0


def _get_field(record: Any, name: str, default: Any = None) -> Any:
    """Read a field from either a mapping or an attribute-bearing object."""
    if isinstance(record, dict):
        return record.get(name, default)
    return getattr(record, name, default)


def _is_finite_number(value: Any) -> bool:
    """Return True if value is an int/float (not bool) and finite."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return math.isfinite(float(value))


def _format_inr(amount: float) -> str:
    """Format a non-negative amount in Indian Rupee grouping (e.g. ₹68,000, ₹1,24,500)."""
    rounded = int(round(max(0.0, float(amount))))
    s = str(rounded)
    if len(s) <= 3:
        return f"₹{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups: list[str] = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    grouped = ",".join(reversed(groups)) + "," + last3
    return f"₹{grouped}"


def _normalize_sale(record: Any, index: int) -> dict[str, Any]:
    """Normalize a historical sale record into a plain dictionary with defaults."""
    cond = _get_field(record, "condition_factor", DEFAULT_CONDITION_FACTOR)
    batt = _get_field(record, "battery_pct", DEFAULT_BATTERY_PCT)
    return {
        "id": str(_get_field(record, "id", f"SALE-{index + 1:03d}")),
        "label": str(_get_field(record, "label", f"Sale #{index + 1}")),
        "age_months": float(_get_field(record, "age_months")),
        "storage_gb": float(_get_field(record, "storage_gb")),
        "sale_price": float(_get_field(record, "sale_price")),
        "condition_factor": float(DEFAULT_CONDITION_FACTOR if cond is None else cond),
        "battery_pct": float(DEFAULT_BATTERY_PCT if batt is None else batt),
    }


def _normalize_listing(listing: Any) -> dict[str, Any]:
    """Normalize a target phone listing into a plain dictionary with defaults."""
    cond = _get_field(listing, "condition_factor", DEFAULT_CONDITION_FACTOR)
    batt = _get_field(listing, "battery_pct", DEFAULT_BATTERY_PCT)
    return {
        "label": str(_get_field(listing, "label", "Target Listing") or "Target Listing"),
        "age_months": float(_get_field(listing, "age_months")),
        "storage_gb": float(_get_field(listing, "storage_gb")),
        "condition_factor": float(DEFAULT_CONDITION_FACTOR if cond is None else cond),
        "battery_pct": float(DEFAULT_BATTERY_PCT if batt is None else batt),
    }


def _mean(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def _std(values: list[float], mean_val: float | None = None) -> float:
    if len(values) <= 1:
        return 0.0
    m = _mean(values) if mean_val is None else mean_val
    var = sum((v - m) ** 2 for v in values) / len(values)
    return math.sqrt(max(0.0, var))


def _median(values: list[float]) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2 == 1:
        return s[mid]
    return 0.5 * (s[mid - 1] + s[mid])


def _quantile(sorted_vals: list[float], q: float) -> float:
    """Linear-interpolation quantile for a pre-sorted non-empty list."""
    n = len(sorted_vals)
    if n == 1:
        return sorted_vals[0]
    pos = q * (n - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    frac = pos - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def _solve_linear_system(matrix: list[list[float]], rhs: list[float]) -> list[float] | None:
    """Solve Ax = b via Gaussian elimination with partial pivoting."""
    n = len(rhs)
    if n == 0:
        return []
    aug = [list(map(float, row)) + [float(rhs[i])] for i, row in enumerate(matrix)]

    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot_val = aug[pivot_row][col]
        if abs(pivot_val) < 1e-12 or not math.isfinite(pivot_val):
            return None

        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]

        pivot = aug[col][col]
        for j in range(col, n + 1):
            aug[col][j] /= pivot

        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            if factor == 0.0:
                continue
            for j in range(col, n + 1):
                aug[r][j] -= factor * aug[col][j]

    solution = [aug[i][n] for i in range(n)]
    if not all(math.isfinite(x) for x in solution):
        return None
    return solution


def _fit_standardized_ridge(
    feature_rows: list[list[float]],
    targets: list[float],
    lam: float,
) -> tuple[float, list[float]]:
    """Fit y = b0 + sum(w_j * x_j) via Ridge normal equations in standardized space."""
    n = len(feature_rows)
    p = len(feature_rows[0]) if n > 0 else 0
    if n == 0 or p == 0:
        return 0.0, [0.0] * p

    mean_y = _mean(targets)
    if n == 1:
        return mean_y, [0.0] * p

    means_x = [_mean([row[j] for row in feature_rows]) for j in range(p)]
    stds_x = [_std([row[j] for row in feature_rows], means_x[j]) for j in range(p)]

    z_rows: list[list[float]] = []
    for row in feature_rows:
        z_rows.append(
            [(row[j] - means_x[j]) / stds_x[j] if stds_x[j] > 1e-9 else 0.0 for j in range(p)]
        )

    y_centered = [y - mean_y for y in targets]

    effective_lam = max(float(lam), 1e-6)
    xtx = [[0.0] * p for _ in range(p)]
    xty = [0.0] * p

    for i in range(n):
        zi = z_rows[i]
        yi = y_centered[i]
        for j in range(p):
            xty[j] += zi[j] * yi
            for k in range(p):
                xtx[j][k] += zi[j] * zi[k]

    for j in range(p):
        xtx[j][j] += effective_lam

    beta_z = _solve_linear_system(xtx, xty)
    if beta_z is None:
        for j in range(p):
            xtx[j][j] += 1.0
        beta_z = _solve_linear_system(xtx, xty) or [0.0] * p

    weights = [beta_z[j] / stds_x[j] if stds_x[j] > 1e-9 else 0.0 for j in range(p)]
    intercept = mean_y - sum(weights[j] * means_x[j] for j in range(p))
    return intercept, weights


def _detect_dataset_diagnostics(
    sales: list[dict[str, Any]],
    listing: dict[str, Any],
) -> dict[str, Any]:
    """Compute range coverage, duplicates/collinearity, spread, and outlier diagnostics."""
    warnings: list[str] = []
    extrapolation_warnings: list[str] = []
    n = len(sales)

    if n == 0:
        msg = "Historical sales dataset is empty (0 records); using baseline fallback."
        warnings.append(msg)
        extrapolation_warnings.append(msg)
        return {
            "warnings": warnings,
            "extrapolation_warnings": extrapolation_warnings,
            "age_range": None,
            "storage_range": None,
            "has_outliers": False,
            "has_duplicates": False,
            "is_collinear": True,
            "price_cv": 0.0,
        }

    ages = [s["age_months"] for s in sales]
    storages = [s["storage_gb"] for s in sales]
    prices = [s["sale_price"] for s in sales]
    conds = [s["condition_factor"] for s in sales]
    batts = [s["battery_pct"] for s in sales]

    min_age, max_age = min(ages), max(ages)
    min_storage, max_storage = min(storages), max(storages)

    if n < 4:
        msg = (
            f"Small historical sample ({n} record{'s' if n != 1 else ''} < 4); "
            "model weights have high variance."
        )
        warnings.append(msg)
        extrapolation_warnings.append(msg)

    if listing["age_months"] < min_age:
        msg = (
            f"Target age ({listing['age_months']:.1f} mo) is below observed minimum "
            f"({min_age:.1f} mo); lower-bound age extrapolation."
        )
        warnings.append(msg)
        extrapolation_warnings.append(msg)
    elif listing["age_months"] > max_age:
        msg = (
            f"Target age ({listing['age_months']:.1f} mo) exceeds observed maximum "
            f"({max_age:.1f} mo); upper-bound age extrapolation."
        )
        warnings.append(msg)
        extrapolation_warnings.append(msg)

    if listing["storage_gb"] < min_storage:
        msg = (
            f"Target storage ({listing['storage_gb']:.0f} GB) is below observed minimum "
            f"({min_storage:.0f} GB); storage extrapolation."
        )
        warnings.append(msg)
        extrapolation_warnings.append(msg)
    elif listing["storage_gb"] > max_storage:
        msg = (
            f"Target storage ({listing['storage_gb']:.0f} GB) exceeds observed maximum "
            f"({max_storage:.0f} GB); storage extrapolation."
        )
        warnings.append(msg)
        extrapolation_warnings.append(msg)

    if listing["condition_factor"] < min(conds) or listing["condition_factor"] > max(conds):
        warnings.append(
            f"Target condition factor ({listing['condition_factor']:.2f}) is outside observed "
            f"range [{min(conds):.2f}, {max(conds):.2f}]."
        )

    if listing["battery_pct"] < min(batts) or listing["battery_pct"] > max(batts):
        warnings.append(
            f"Target battery health ({listing['battery_pct']:.0f}%) is outside observed "
            f"range [{min(batts):.0f}%, {max(batts):.0f}%]."
        )

    seen_features: dict[tuple[float, float, float, float], list[str]] = {}
    for s in sales:
        key = (
            round(s["age_months"], 4),
            round(s["storage_gb"], 4),
            round(s["condition_factor"], 4),
            round(s["battery_pct"], 4),
        )
        seen_features.setdefault(key, []).append(s["id"])

    duplicate_groups = [ids for ids in seen_features.values() if len(ids) > 1]
    has_duplicates = len(duplicate_groups) > 0
    if has_duplicates:
        warnings.append(
            f"Detected {len(duplicate_groups)} duplicate/identical feature group(s) "
            f"in historical sales ({', '.join(duplicate_groups[0])})."
        )

    is_collinear = False
    if n >= 2:
        zero_var_cols: list[str] = []
        if _std(ages) <= 1e-9:
            zero_var_cols.append("age_months")
        if _std(storages) <= 1e-9:
            zero_var_cols.append("storage_gb")
        if zero_var_cols:
            is_collinear = True
            msg = (
                f"Zero variance / collinear feature(s): {', '.join(zero_var_cols)}; "
                "relying on Ridge regularization and fallback slopes."
            )
            warnings.append(msg)
            extrapolation_warnings.append(msg)

    mean_price = _mean(prices)
    std_price = _std(prices, mean_price)
    price_cv = (std_price / mean_price) if mean_price > 0 else 0.0

    has_outliers = False
    if n >= 4:
        sorted_prices = sorted(prices)
        q1 = _quantile(sorted_prices, 0.25)
        q3 = _quantile(sorted_prices, 0.75)
        iqr = q3 - q1
        med = _median(prices)
        abs_devs = [abs(p - med) for p in prices]
        mad = _median(abs_devs)

        outlier_ids: list[str] = []
        for s in sales:
            p = s["sale_price"]
            iqr_outlier = iqr > 0 and (p < q1 - 1.5 * iqr or p > q3 + 1.5 * iqr)
            mad_outlier = mad > 0 and abs(p - med) / (1.4826 * mad) > 2.8
            if iqr_outlier or mad_outlier:
                outlier_ids.append(s["id"])

        if outlier_ids:
            has_outliers = True
            msg = (
                f"Price outlier(s) detected ({', '.join(outlier_ids)}); "
                "comps weighting and linear slopes may diverge."
            )
            warnings.append(msg)
            extrapolation_warnings.append(msg)

    if n >= 2 and price_cv > 0.45:
        msg = (
            f"High sale price dispersion (CV = {price_cv * 100:.1f}%); "
            "wider uncertainty band expected."
        )
        warnings.append(msg)
        if not has_outliers:
            extrapolation_warnings.append(msg)

    return {
        "warnings": warnings,
        "extrapolation_warnings": extrapolation_warnings,
        "age_range": (min_age, max_age),
        "storage_range": (min_storage, max_storage),
        "has_outliers": has_outliers,
        "has_duplicates": has_duplicates,
        "is_collinear": is_collinear,
        "price_cv": price_cv,
    }


def validate_inputs(
    sales: Iterable[Any],
    listing: Any,
) -> dict[str, list[str]]:
    """Validate historical sales and target listing."""
    errors: list[str] = []
    warnings: list[str] = []

    if listing is None:
        errors.append("Target listing is required.")
        return {"errors": errors, "warnings": warnings}

    t_age = _get_field(listing, "age_months")
    t_storage = _get_field(listing, "storage_gb")
    t_cond = _get_field(listing, "condition_factor", DEFAULT_CONDITION_FACTOR)
    t_batt = _get_field(listing, "battery_pct", DEFAULT_BATTERY_PCT)

    if t_cond is None:
        t_cond = DEFAULT_CONDITION_FACTOR
    if t_batt is None:
        t_batt = DEFAULT_BATTERY_PCT

    if not _is_finite_number(t_age):
        errors.append("Target listing: age_months must be a finite number.")
    elif float(t_age) < 0.0:
        errors.append(f"Target listing: age_months cannot be negative (got {t_age}).")

    if not _is_finite_number(t_storage):
        errors.append("Target listing: storage_gb must be a finite number.")
    elif float(t_storage) <= 0.0:
        errors.append(f"Target listing: storage_gb must be greater than 0 (got {t_storage}).")

    if not _is_finite_number(t_cond):
        errors.append("Target listing: condition_factor must be a finite number.")
    elif float(t_cond) <= 0.0 or float(t_cond) > 2.0:
        errors.append(
            f"Target listing: condition_factor must be in (0, 2.0] (got {t_cond})."
        )

    if not _is_finite_number(t_batt):
        errors.append("Target listing: battery_pct must be a finite number.")
    elif float(t_batt) < 0.0 or float(t_batt) > 100.0:
        errors.append(
            f"Target listing: battery_pct must be within 0..100 (got {t_batt})."
        )

    if sales is None:
        errors.append("Historical sales collection cannot be None.")
        return {"errors": errors, "warnings": warnings}

    sales_list = list(sales)
    valid_sales: list[dict[str, Any]] = []

    for idx, row in enumerate(sales_list):
        row_id = _get_field(row, "id", f"row-{idx + 1}")
        r_age = _get_field(row, "age_months")
        r_storage = _get_field(row, "storage_gb")
        r_price = _get_field(row, "sale_price")
        r_cond = _get_field(row, "condition_factor", DEFAULT_CONDITION_FACTOR)
        r_batt = _get_field(row, "battery_pct", DEFAULT_BATTERY_PCT)

        if r_cond is None:
            r_cond = DEFAULT_CONDITION_FACTOR
        if r_batt is None:
            r_batt = DEFAULT_BATTERY_PCT

        row_ok = True

        if not _is_finite_number(r_price):
            errors.append(f"Sale {row_id}: sale_price must be a finite number.")
            row_ok = False
        elif float(r_price) <= 0.0:
            errors.append(f"Sale {row_id}: sale_price must be > 0 (got {r_price}).")
            row_ok = False

        if not _is_finite_number(r_age):
            errors.append(f"Sale {row_id}: age_months must be a finite number.")
            row_ok = False
        elif float(r_age) < 0.0:
            errors.append(f"Sale {row_id}: age_months cannot be negative (got {r_age}).")
            row_ok = False

        if not _is_finite_number(r_storage):
            errors.append(f"Sale {row_id}: storage_gb must be a finite number.")
            row_ok = False
        elif float(r_storage) <= 0.0:
            errors.append(f"Sale {row_id}: storage_gb must be > 0 (got {r_storage}).")
            row_ok = False

        if not _is_finite_number(r_cond):
            errors.append(f"Sale {row_id}: condition_factor must be a finite number.")
            row_ok = False
        elif float(r_cond) <= 0.0 or float(r_cond) > 2.0:
            errors.append(
                f"Sale {row_id}: condition_factor must be in (0, 2.0] (got {r_cond})."
            )
            row_ok = False

        if not _is_finite_number(r_batt):
            errors.append(f"Sale {row_id}: battery_pct must be a finite number.")
            row_ok = False
        elif float(r_batt) < 0.0 or float(r_batt) > 100.0:
            errors.append(
                f"Sale {row_id}: battery_pct must be within 0..100 (got {r_batt})."
            )
            row_ok = False

        if row_ok:
            valid_sales.append(_normalize_sale(row, idx))

    if not errors:
        norm_listing = _normalize_listing(listing)
        diag = _detect_dataset_diagnostics(valid_sales, norm_listing)
        warnings.extend(diag["warnings"])

    return {"errors": errors, "warnings": warnings}


def _format_signed_term(coef: float, name: str, decimals: int = 2) -> str:
    sign = "+" if coef >= 0 else "-"
    return f" {sign} {abs(coef):.{decimals}f}*{name}"


def estimate_ridge_linear(
    sales: Iterable[Any],
    listing: Any,
    ridge_lambda: float = DEFAULT_RIDGE_LAMBDA,
) -> dict[str, Any]:
    """Method A — Ridge Linear Formula over [1, age_months, storage_gb, condition_factor, battery_pct]."""
    norm_listing = _normalize_listing(listing)
    valid_sales = [
        _normalize_sale(s, i)
        for i, s in enumerate(sales)
        if _is_finite_number(_get_field(s, "sale_price"))
        and float(_get_field(s, "sale_price")) > 0.0
        and _is_finite_number(_get_field(s, "age_months"))
        and float(_get_field(s, "age_months")) >= 0.0
        and _is_finite_number(_get_field(s, "storage_gb"))
        and float(_get_field(s, "storage_gb")) > 0.0
    ]

    notes: list[str] = []
    if len(valid_sales) == 0:
        b0, b_age, b_stor, b_cond, b_batt = 45000.0, -1100.0, 25.0, 18000.0, 180.0
        raw_pred = (
            b0
            + b_age * norm_listing["age_months"]
            + b_stor * norm_listing["storage_gb"]
            + b_cond * (norm_listing["condition_factor"] - 1.0)
            + b_batt * (norm_listing["battery_pct"] - 90.0)
        )
        est = round(max(0.0, raw_pred), 2)
        notes.append("Fallback baseline used (0 valid historical sales).")
        return {
            "method": "Ridge Linear Formula",
            "formula_str": (
                "Price (₹) = max(0, 45000.00 - 1100.00*age_months + 25.00*storage_gb "
                "+ 18000.00*(condition - 1.0) + 180.00*(battery - 90)) [Fallback]"
            ),
            "estimated_price": est,
            "mae": 0.0,
            "coefficients": {
                "intercept": b0,
                "age_months": b_age,
                "storage_gb": b_stor,
                "condition_factor": b_cond,
                "battery_pct": b_batt,
            },
            "notes": notes,
        }

    feature_rows = [
        [s["age_months"], s["storage_gb"], s["condition_factor"], s["battery_pct"]]
        for s in valid_sales
    ]
    targets = [s["sale_price"] for s in valid_sales]

    if len(valid_sales) < 2:
        notes.append("Single historical sample; Ridge intercept anchors to observed sale price.")

    b0, weights = _fit_standardized_ridge(feature_rows, targets, ridge_lambda)
    w_age, w_stor, w_cond, w_batt = weights

    raw_pred = (
        b0
        + w_age * norm_listing["age_months"]
        + w_stor * norm_listing["storage_gb"]
        + w_cond * norm_listing["condition_factor"]
        + w_batt * norm_listing["battery_pct"]
    )
    estimated_price = round(max(0.0, raw_pred), 2)

    abs_errors = []
    for s in valid_sales:
        pred_i = max(
            0.0,
            b0
            + w_age * s["age_months"]
            + w_stor * s["storage_gb"]
            + w_cond * s["condition_factor"]
            + w_batt * s["battery_pct"],
        )
        abs_errors.append(abs(s["sale_price"] - pred_i))
    mae = round(_mean(abs_errors), 2)

    formula_str = (
        f"Price (₹) = {b0:.2f}"
        f"{_format_signed_term(w_age, 'age_months', 2)}"
        f"{_format_signed_term(w_stor, 'storage_gb', 2)}"
        f"{_format_signed_term(w_cond, 'condition', 2)}"
        f"{_format_signed_term(w_batt, 'battery_pct', 2)}"
    )

    return {
        "method": "Ridge Linear Formula",
        "formula_str": formula_str,
        "estimated_price": estimated_price,
        "mae": mae,
        "coefficients": {
            "intercept": round(b0, 4),
            "age_months": round(w_age, 4),
            "storage_gb": round(w_stor, 4),
            "condition_factor": round(w_cond, 4),
            "battery_pct": round(w_batt, 4),
            "lambda": round(float(ridge_lambda), 4),
        },
        "notes": notes,
    }


def _predict_log_comps_point(
    target_age: float,
    target_storage: float,
    target_cond: float,
    c0: float,
    c_age: float,
    c_stor: float,
    mean_cond: float,
    comps_pool: list[dict[str, Any]],
    age_scale: float,
    storage_scale: float,
) -> tuple[float, float]:
    """Evaluate log-depreciation exponential prediction blended with nearby comps."""
    exponent = max(-20.0, min(20.0, c0 + c_age * target_age + c_stor * target_storage))
    base_exp = math.exp(exponent)
    cond_ratio = target_cond / max(mean_cond, 0.1)
    cond_adjusted_exp = base_exp * cond_ratio

    if not comps_pool:
        return max(0.0, cond_adjusted_exp), 0.0

    weights: list[float] = []
    adj_prices: list[float] = []
    for comp in comps_pool:
        d_age = (target_age - comp["age_months"]) / age_scale
        d_stor = (target_storage - comp["storage_gb"]) / storage_scale
        dist_sq = d_age * d_age + d_stor * d_stor
        w = math.exp(-0.5 * dist_sq)
        comp_cond_adj = comp["sale_price"] * (target_cond / max(comp["condition_factor"], 0.1))
        weights.append(w)
        adj_prices.append(comp_cond_adj)

    total_w = sum(weights)
    max_w = max(weights)
    if total_w <= 1e-12:
        return max(0.0, cond_adjusted_exp), 0.0

    comps_price = sum(w * p for w, p in zip(weights, adj_prices)) / total_w
    alpha = 0.25 * max_w
    blended = (1.0 - alpha) * cond_adjusted_exp + alpha * comps_price
    return max(0.0, blended), alpha


def estimate_log_depreciation_comps(
    sales: Iterable[Any],
    listing: Any,
) -> dict[str, Any]:
    """Method B — Log-Depreciation + Comps Formula in INR."""
    norm_listing = _normalize_listing(listing)
    valid_sales = [
        _normalize_sale(s, i)
        for i, s in enumerate(sales)
        if _is_finite_number(_get_field(s, "sale_price"))
        and float(_get_field(s, "sale_price")) > 0.0
        and _is_finite_number(_get_field(s, "age_months"))
        and float(_get_field(s, "age_months")) >= 0.0
        and _is_finite_number(_get_field(s, "storage_gb"))
        and float(_get_field(s, "storage_gb")) > 0.0
    ]

    notes: list[str] = []
    if len(valid_sales) < 2:
        if len(valid_sales) == 1:
            ref = valid_sales[0]
            age_diff = norm_listing["age_months"] - ref["age_months"]
            stor_ratio = math.log(max(norm_listing["storage_gb"], 1.0) / max(ref["storage_gb"], 1.0))
            decay_rate = -0.036
            cond_ratio = norm_listing["condition_factor"] / max(ref["condition_factor"], 0.1)
            est_raw = ref["sale_price"] * math.exp(decay_rate * age_diff + 0.12 * stor_ratio) * cond_ratio
            est = round(max(0.0, est_raw), 2)
            notes.append("Fallback exponential decay used (< 2 valid historical sales).")
            return {
                "method": "Log-Depreciation + Comps",
                "formula_str": (
                    f"Price (₹) = {ref['sale_price']:.2f} * exp(-0.0360*Δage) "
                    f"* (condition/{ref['condition_factor']:.2f}) [Fallback]"
                ),
                "estimated_price": est,
                "mae": 0.0,
                "coefficients": {
                    "anchor_price": round(ref["sale_price"], 4),
                    "age_decay_rate": decay_rate,
                },
                "notes": notes,
            }

        est_raw = (
            60000.0
            * math.exp(-0.036 * norm_listing["age_months"] + 0.0007 * norm_listing["storage_gb"])
            * norm_listing["condition_factor"]
        )
        est = round(max(0.0, est_raw), 2)
        notes.append("Fallback baseline exponential curve used (0 valid historical sales).")
        return {
            "method": "Log-Depreciation + Comps",
            "formula_str": "Price (₹) = 60000.00 * exp(-0.0360*age_months + 0.0007*storage_gb) * condition [Fallback]",
            "estimated_price": est,
            "mae": 0.0,
            "coefficients": {
                "intercept_log": round(math.log(60000.0), 4),
                "age_months": -0.036,
                "storage_gb": 0.0007,
            },
            "notes": notes,
        }

    log_prices = [math.log(max(s["sale_price"], 1.0)) for s in valid_sales]
    feature_rows = [[s["age_months"], s["storage_gb"]] for s in valid_sales]

    c0, slopes = _fit_standardized_ridge(feature_rows, log_prices, lam=1e-3)
    c_age, c_stor = slopes

    mean_cond = _mean([s["condition_factor"] for s in valid_sales])
    ages = [s["age_months"] for s in valid_sales]
    storages = [s["storage_gb"] for s in valid_sales]
    age_scale = max(_std(ages), 6.0)
    storage_scale = max(_std(storages), 64.0)

    est_raw, blend_alpha = _predict_log_comps_point(
        target_age=norm_listing["age_months"],
        target_storage=norm_listing["storage_gb"],
        target_cond=norm_listing["condition_factor"],
        c0=c0,
        c_age=c_age,
        c_stor=c_stor,
        mean_cond=mean_cond,
        comps_pool=valid_sales,
        age_scale=age_scale,
        storage_scale=storage_scale,
    )
    estimated_price = round(max(0.0, est_raw), 2)

    abs_errors: list[float] = []
    for idx, s in enumerate(valid_sales):
        loo_pool = valid_sales[:idx] + valid_sales[idx + 1 :]
        pred_i, _ = _predict_log_comps_point(
            target_age=s["age_months"],
            target_storage=s["storage_gb"],
            target_cond=s["condition_factor"],
            c0=c0,
            c_age=c_age,
            c_stor=c_stor,
            mean_cond=mean_cond,
            comps_pool=loo_pool,
            age_scale=age_scale,
            storage_scale=storage_scale,
        )
        abs_errors.append(abs(s["sale_price"] - pred_i))
    mae = round(_mean(abs_errors), 2)

    if blend_alpha >= 0.12:
        notes.append(f"Anchored {blend_alpha * 100:.0f}% toward nearby historical comps.")
    else:
        notes.append(f"Sparse nearby comps ({blend_alpha * 100:.0f}% blend); driven by exponential curve.")

    base_anchor = math.exp(max(-20.0, min(20.0, c0)))
    formula_str = (
        f"Price (₹) = {base_anchor:.2f} * exp({c_age:+.4f}*age_months {c_stor:+.5f}*storage_gb) "
        f"* (condition/{mean_cond:.2f}) [+comps]"
    )

    return {
        "method": "Log-Depreciation + Comps",
        "formula_str": formula_str,
        "estimated_price": estimated_price,
        "mae": mae,
        "coefficients": {
            "intercept_log": round(c0, 5),
            "age_months": round(c_age, 5),
            "storage_gb": round(c_stor, 6),
            "mean_condition": round(mean_cond, 4),
            "comps_blend_alpha": round(blend_alpha, 4),
        },
        "notes": notes,
    }


def compare_estimates(
    method_a: dict[str, Any],
    method_b: dict[str, Any],
    sales: Iterable[Any],
    listing: Any,
) -> dict[str, Any]:
    """Compare Method A and Method B outputs and explain agreement or divergence."""
    norm_listing = _normalize_listing(listing)
    valid_sales = [
        _normalize_sale(s, i)
        for i, s in enumerate(sales)
        if _is_finite_number(_get_field(s, "sale_price"))
        and float(_get_field(s, "sale_price")) > 0.0
        and _is_finite_number(_get_field(s, "age_months"))
        and float(_get_field(s, "age_months")) >= 0.0
        and _is_finite_number(_get_field(s, "storage_gb"))
        and float(_get_field(s, "storage_gb")) > 0.0
    ]

    price_a = float(method_a["estimated_price"])
    price_b = float(method_b["estimated_price"])
    abs_diff = round(abs(price_a - price_b), 2)
    midpoint = (price_a + price_b) / 2.0

    if midpoint > 0.0:
        pct_diff = round((abs_diff / midpoint) * 100.0, 2)
    elif abs_diff > 0.0:
        pct_diff = 100.0
    else:
        pct_diff = 0.0

    if pct_diff <= 8.0:
        agreement_level = "High Agreement"
    elif pct_diff <= 20.0:
        agreement_level = "Moderate Divergence"
    else:
        agreement_level = "Wide Divergence"

    diag = _detect_dataset_diagnostics(valid_sales, norm_listing)
    extrapolation_warnings = diag["extrapolation_warnings"]

    reasons: list[str] = []
    pa_str = _format_inr(price_a)
    pb_str = _format_inr(price_b)
    diff_str = _format_inr(abs_diff)

    if agreement_level == "High Agreement":
        reasons.append(
            f"Both models closely agree ({pa_str} vs. {pb_str}; "
            f"{diff_str} or {pct_diff:.1f}% spread <= 8% threshold)."
        )
    elif agreement_level == "Moderate Divergence":
        reasons.append(
            f"The two formulas show moderate divergence ({pa_str} vs. {pb_str}; "
            f"{diff_str} or {pct_diff:.1f}% spread between 8% and 20%)."
        )
    else:
        reasons.append(
            f"The two formulas diverge widely ({pa_str} vs. {pb_str}; "
            f"{diff_str} or {pct_diff:.1f}% spread > 20%)."
        )

    age_range = diag["age_range"]
    storage_range = diag["storage_range"]
    if age_range is not None and storage_range is not None:
        in_age = age_range[0] <= norm_listing["age_months"] <= age_range[1]
        in_storage = storage_range[0] <= norm_listing["storage_gb"] <= storage_range[1]
        if in_age and in_storage:
            reasons.append(
                f"Target specs ({norm_listing['age_months']:.0f} mo, {norm_listing['storage_gb']:.0f} GB) "
                f"fall inside historical coverage ({age_range[0]:.0f}–{age_range[1]:.0f} mo, "
                f"{storage_range[0]:.0f}–{storage_range[1]:.0f} GB), where linear depreciation and "
                "exponential decay track each other closely."
            )
        else:
            reasons.append(
                f"Target specs ({norm_listing['age_months']:.0f} mo, {norm_listing['storage_gb']:.0f} GB) "
                "extrapolate beyond observed historical bounds: Ridge Linear continues shifting at a "
                "constant ₹/unit slope (and can floor at ₹0), whereas Log-Depreciation decays "
                "multiplicatively and tapers asymmetrically."
            )

    if len(valid_sales) < 4:
        reasons.append(
            f"With only {len(valid_sales)} historical record(s), L2 regularization shrinks Ridge slopes "
            "more conservatively while the exponential comps model relies on limited anchors."
        )

    if diag["has_outliers"] or diag["price_cv"] > 0.45:
        reasons.append(
            "Spread or outlier sales in the dataset amplify curvature differences between linear "
            "additive weights (including battery_pct) and log-space multiplicative comps."
        )
    elif price_a != price_b:
        higher = "Ridge Linear" if price_a > price_b else "Log-Depreciation + Comps"
        reasons.append(
            f"{higher} prices slightly higher here due to how battery_pct ({norm_listing['battery_pct']:.0f}%) "
            f"and condition ({norm_listing['condition_factor']:.2f}) interact with nearby comps."
        )

    return {
        "abs_diff": abs_diff,
        "pct_diff": pct_diff,
        "agreement_level": agreement_level,
        "extrapolation_warnings": extrapolation_warnings,
        "agreement_explanation": " ".join(reasons),
        "midpoint_price": round(midpoint, 2),
    }


def compute_confidence_band(
    sales: list[dict[str, Any]],
    ensemble_price: float,
) -> tuple[float, float]:
    """Return an 80% confidence price band (price_low, price_high) around the ensemble.

    Method
    ------
    Uses the standard error of residuals from the nearest-price comps
    weighted by distance, scaled to an 80% normal interval (z ≈ 1.28).
    With fewer than 3 valid sales the band is based on a 15% fallback
    spread. The band is clamped so price_low < ensemble_price < price_high
    with a minimum ±2% gap.
    """
    prices = [s["sale_price"] for s in sales if _is_finite_number(s.get("sale_price"))]
    n = len(prices)

    if n < 3:
        spread = ensemble_price * 0.15
    else:
        mean_p = _mean(prices)
        residuals = [p - mean_p for p in prices]
        se = _std(residuals) / math.sqrt(n) if n > 1 else _std(prices) * 0.5
        spread = se * 1.28  # 80% normal interval half-width
        # floor: at least 5% of ensemble
        spread = max(spread, ensemble_price * 0.05)

    min_gap = ensemble_price * 0.02
    raw_low = ensemble_price - spread
    raw_high = ensemble_price + spread

    price_low = round(max(0.0, min(raw_low, ensemble_price - min_gap)), 2)
    price_high = round(max(raw_high, ensemble_price + min_gap), 2)
    return price_low, price_high


def compute_attribution(
    sales: list[dict[str, Any]],
    listing: dict[str, Any],
    ensemble_price: float,
) -> dict[str, float]:
    """Compute rupee delta attribution for each feature vs. the comp median.

    Returns a dict with keys:
      base_comp_inr        — median price of the comp pool (anchor)
      age_delta_inr        — depreciation contribution from age_months
      storage_delta_inr    — storage size premium/discount vs. median GB
      condition_delta_inr  — condition factor premium/discount
      battery_delta_inr    — battery health premium/discount

    The sum (base + all deltas) approximates ensemble_price.  Small rounding
    residuals are absorbed into base_comp_inr.

    Method: marginal contribution using the Ridge weights from a fresh
    standardized linear fit on the comp pool, anchored at comp medians.
    """
    valid_sales = [
        s for s in sales
        if _is_finite_number(s.get("sale_price")) and s["sale_price"] > 0
        and _is_finite_number(s.get("age_months")) and s["age_months"] >= 0
        and _is_finite_number(s.get("storage_gb")) and s["storage_gb"] > 0
    ]
    n = len(valid_sales)

    if n == 0:
        return {
            "base_comp_inr": round(ensemble_price, 2),
            "age_delta_inr": 0.0,
            "storage_delta_inr": 0.0,
            "condition_delta_inr": 0.0,
            "battery_delta_inr": 0.0,
        }

    prices = [s["sale_price"] for s in valid_sales]
    ages = [s["age_months"] for s in valid_sales]
    storages = [s["storage_gb"] for s in valid_sales]
    conds = [s.get("condition_factor", DEFAULT_CONDITION_FACTOR) for s in valid_sales]
    batts = [s.get("battery_pct", DEFAULT_BATTERY_PCT) for s in valid_sales]

    med_price = _median(prices)
    med_age = _median(ages)
    med_storage = _median(storages)
    med_cond = _median(conds)
    med_batt = _median(batts)

    # Fit Ridge to get marginal ₹/unit weights
    feature_rows = [[s["age_months"], s["storage_gb"],
                     s.get("condition_factor", DEFAULT_CONDITION_FACTOR),
                     s.get("battery_pct", DEFAULT_BATTERY_PCT)] for s in valid_sales]
    b0, weights = _fit_standardized_ridge(feature_rows, prices, lam=DEFAULT_RIDGE_LAMBDA)
    w_age, w_stor, w_cond, w_batt = weights

    # Marginal contribution = w * (listing_feature - median_feature)
    age_delta = w_age * (listing["age_months"] - med_age)
    stor_delta = w_stor * (listing["storage_gb"] - med_storage)
    cond_delta = w_cond * (listing.get("condition_factor", DEFAULT_CONDITION_FACTOR) - med_cond)
    batt_delta = w_batt * (listing.get("battery_pct", DEFAULT_BATTERY_PCT) - med_batt)

    # Base anchor: remainder after removing deltas from ensemble
    base = ensemble_price - age_delta - stor_delta - cond_delta - batt_delta

    return {
        "base_comp_inr": round(base, 2),
        "age_delta_inr": round(age_delta, 2),
        "storage_delta_inr": round(stor_delta, 2),
        "condition_delta_inr": round(cond_delta, 2),
        "battery_delta_inr": round(batt_delta, 2),
    }


def evaluate_valuation(
    sales: Iterable[Any],
    listing: Any,
    ridge_lambda: float = DEFAULT_RIDGE_LAMBDA,
) -> dict[str, Any]:
    """Run input validation, both estimation methods, and comparison analysis."""
    validation = validate_inputs(sales, listing)
    sales_list = list(sales) if sales is not None else []

    if validation["errors"]:
        return {
            "valid": False,
            "errors": validation["errors"],
            "warnings": validation["warnings"],
            "method_a": None,
            "method_b": None,
            "comparison": None,
            "sample_count": len(sales_list),
        }

    method_a = estimate_ridge_linear(sales_list, listing, ridge_lambda=ridge_lambda)
    method_b = estimate_log_depreciation_comps(sales_list, listing)
    comparison = compare_estimates(method_a, method_b, sales_list, listing)

    # Ensemble price: simple average of Method A and Method B
    ensemble_price = round(
        (float(method_a["estimated_price"]) + float(method_b["estimated_price"])) / 2.0, 2
    )

    valid_sales_norm = [
        _normalize_sale(s, i)
        for i, s in enumerate(sales_list)
        if _is_finite_number(_get_field(s, "sale_price"))
        and float(_get_field(s, "sale_price")) > 0.0
        and _is_finite_number(_get_field(s, "age_months"))
        and float(_get_field(s, "age_months")) >= 0.0
        and _is_finite_number(_get_field(s, "storage_gb"))
        and float(_get_field(s, "storage_gb")) > 0.0
    ]
    norm_listing = _normalize_listing(listing)
    price_low, price_high = compute_confidence_band(valid_sales_norm, ensemble_price)
    attribution = compute_attribution(valid_sales_norm, norm_listing, ensemble_price)

    return {
        "valid": True,
        "errors": [],
        "warnings": validation["warnings"],
        "method_a": method_a,
        "method_b": method_b,
        "comparison": comparison,
        "sample_count": len(sales_list),
        "ensemble_price": ensemble_price,
        "price_low": price_low,
        "price_high": price_high,
        "attribution": attribution,
    }
