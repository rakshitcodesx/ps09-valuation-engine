const DEFAULT_CONDITION_FACTOR = 1.0;
const DEFAULT_BATTERY_PCT = 90.0;
const DEFAULT_RIDGE_LAMBDA = 1.0;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function formatInr(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "—";
  const rounded = Math.round(Math.max(0, amount));
  return `₹${rounded.toLocaleString("en-IN")}`;
}

function normalizeSale(record, index) {
  const cond = record?.condition_factor;
  const batt = record?.battery_pct;
  return {
    id: String(record?.id ?? `SALE-${String(index + 1).padStart(3, "0")}`),
    label: String(record?.label ?? `Sale #${index + 1}`),
    age_months: Number(record?.age_months),
    storage_gb: Number(record?.storage_gb),
    sale_price: Number(record?.sale_price),
    condition_factor: Number(cond == null ? DEFAULT_CONDITION_FACTOR : cond),
    battery_pct: Number(batt == null ? DEFAULT_BATTERY_PCT : batt),
  };
}

function normalizeListing(listing) {
  const cond = listing?.condition_factor;
  const batt = listing?.battery_pct;
  return {
    label: String(listing?.label || "Target Listing"),
    age_months: Number(listing?.age_months),
    storage_gb: Number(listing?.storage_gb),
    condition_factor: Number(cond == null ? DEFAULT_CONDITION_FACTOR : cond),
    battery_pct: Number(batt == null ? DEFAULT_BATTERY_PCT : batt),
  };
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function std(values, meanVal = null) {
  if (values.length <= 1) return 0;
  const m = meanVal === null ? mean(values) : meanVal;
  const variance =
    values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(Math.max(0, variance));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function quantile(sortedVals, q) {
  const n = sortedVals.length;
  if (n === 1) return sortedVals[0];
  const pos = q * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sortedVals[lo] * (1 - frac) + sortedVals[hi] * frac;
}

function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  if (n === 0) return [];
  const aug = matrix.map((row, i) => [...row.map(Number), Number(rhs[i])]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = r;
      }
    }
    const pivotVal = aug[pivotRow][col];
    if (Math.abs(pivotVal) < 1e-12 || !Number.isFinite(pivotVal)) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = col; j <= n; j += 1) {
      aug[col][j] /= pivot;
    }

    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  const solution = aug.map((row) => row[n]);
  return solution.every((x) => Number.isFinite(x)) ? solution : null;
}

function fitStandardizedRidge(featureRows, targets, lam) {
  const n = featureRows.length;
  const p = n > 0 ? featureRows[0].length : 0;
  if (n === 0 || p === 0) {
    return [0, new Array(p).fill(0)];
  }

  const meanY = mean(targets);
  if (n === 1) {
    return [meanY, new Array(p).fill(0)];
  }

  const meansX = [];
  const stdsX = [];
  for (let j = 0; j < p; j += 1) {
    const col = featureRows.map((row) => row[j]);
    const mx = mean(col);
    meansX.push(mx);
    stdsX.push(std(col, mx));
  }

  const zRows = featureRows.map((row) =>
    row.map((val, j) => (stdsX[j] > 1e-9 ? (val - meansX[j]) / stdsX[j] : 0))
  );
  const yCentered = targets.map((y) => y - meanY);

  const effectiveLam = Math.max(Number(lam), 1e-6);
  const xtx = Array.from({ length: p }, () => new Array(p).fill(0));
  const xty = new Array(p).fill(0);

  for (let i = 0; i < n; i += 1) {
    const zi = zRows[i];
    const yi = yCentered[i];
    for (let j = 0; j < p; j += 1) {
      xty[j] += zi[j] * yi;
      for (let k = 0; k < p; k += 1) {
        xtx[j][k] += zi[j] * zi[k];
      }
    }
  }

  for (let j = 0; j < p; j += 1) {
    xtx[j][j] += effectiveLam;
  }

  let betaZ = solveLinearSystem(xtx, xty);
  if (!betaZ) {
    for (let j = 0; j < p; j += 1) {
      xtx[j][j] += 1;
    }
    betaZ = solveLinearSystem(xtx, xty) ?? new Array(p).fill(0);
  }

  const weights = betaZ.map((b, j) => (stdsX[j] > 1e-9 ? b / stdsX[j] : 0));
  const intercept =
    meanY - weights.reduce((acc, w, j) => acc + w * meansX[j], 0);
  return [intercept, weights];
}

function detectDatasetDiagnostics(sales, listing) {
  const warnings = [];
  const extrapolationWarnings = [];
  const n = sales.length;

  if (n === 0) {
    const msg =
      "Historical sales dataset is empty (0 records); using baseline fallback.";
    warnings.push(msg);
    extrapolationWarnings.push(msg);
    return {
      warnings,
      extrapolationWarnings,
      ageRange: null,
      storageRange: null,
      hasOutliers: false,
      hasDuplicates: false,
      isCollinear: true,
      priceCv: 0,
    };
  }

  const ages = sales.map((s) => s.age_months);
  const storages = sales.map((s) => s.storage_gb);
  const prices = sales.map((s) => s.sale_price);
  const conds = sales.map((s) => s.condition_factor);
  const batts = sales.map((s) => s.battery_pct);

  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);
  const minStorage = Math.min(...storages);
  const maxStorage = Math.max(...storages);

  if (n < 4) {
    const msg = `Small historical sample (${n} record${n === 1 ? "" : "s"} < 4); model weights have high variance.`;
    warnings.push(msg);
    extrapolationWarnings.push(msg);
  }

  if (listing.age_months < minAge) {
    const msg = `Target age (${listing.age_months.toFixed(1)} mo) is below observed minimum (${minAge.toFixed(1)} mo); lower-bound age extrapolation.`;
    warnings.push(msg);
    extrapolationWarnings.push(msg);
  } else if (listing.age_months > maxAge) {
    const msg = `Target age (${listing.age_months.toFixed(1)} mo) exceeds observed maximum (${maxAge.toFixed(1)} mo); upper-bound age extrapolation.`;
    warnings.push(msg);
    extrapolationWarnings.push(msg);
  }

  if (listing.storage_gb < minStorage) {
    const msg = `Target storage (${listing.storage_gb.toFixed(0)} GB) is below observed minimum (${minStorage.toFixed(0)} GB); storage extrapolation.`;
    warnings.push(msg);
    extrapolationWarnings.push(msg);
  } else if (listing.storage_gb > maxStorage) {
    const msg = `Target storage (${listing.storage_gb.toFixed(0)} GB) exceeds observed maximum (${maxStorage.toFixed(0)} GB); storage extrapolation.`;
    warnings.push(msg);
    extrapolationWarnings.push(msg);
  }

  const minCond = Math.min(...conds);
  const maxCond = Math.max(...conds);
  if (listing.condition_factor < minCond || listing.condition_factor > maxCond) {
    warnings.push(
      `Target condition factor (${listing.condition_factor.toFixed(2)}) is outside observed range [${minCond.toFixed(2)}, ${maxCond.toFixed(2)}].`
    );
  }

  const minBatt = Math.min(...batts);
  const maxBatt = Math.max(...batts);
  if (listing.battery_pct < minBatt || listing.battery_pct > maxBatt) {
    warnings.push(
      `Target battery health (${listing.battery_pct.toFixed(0)}%) is outside observed range [${minBatt.toFixed(0)}%, ${maxBatt.toFixed(0)}%].`
    );
  }

  const seenFeatures = new Map();
  for (const s of sales) {
    const key = [
      roundTo(s.age_months, 4),
      roundTo(s.storage_gb, 4),
      roundTo(s.condition_factor, 4),
      roundTo(s.battery_pct, 4),
    ].join("|");
    if (!seenFeatures.has(key)) {
      seenFeatures.set(key, []);
    }
    seenFeatures.get(key).push(s.id);
  }

  const duplicateGroups = [...seenFeatures.values()].filter((ids) => ids.length > 1);
  const hasDuplicates = duplicateGroups.length > 0;
  if (hasDuplicates) {
    warnings.push(
      `Detected ${duplicateGroups.length} duplicate/identical feature group(s) in historical sales (${duplicateGroups[0].join(", ")}).`
    );
  }

  let isCollinear = false;
  if (n >= 2) {
    const zeroVarCols = [];
    if (std(ages) <= 1e-9) zeroVarCols.push("age_months");
    if (std(storages) <= 1e-9) zeroVarCols.push("storage_gb");
    if (zeroVarCols.length > 0) {
      isCollinear = true;
      const msg = `Zero variance / collinear feature(s): ${zeroVarCols.join(", ")}; relying on Ridge regularization and fallback slopes.`;
      warnings.push(msg);
      extrapolationWarnings.push(msg);
    }
  }

  const meanPrice = mean(prices);
  const stdPrice = std(prices, meanPrice);
  const priceCv = meanPrice > 0 ? stdPrice / meanPrice : 0;

  let hasOutliers = false;
  if (n >= 4) {
    const sortedPrices = [...prices].sort((a, b) => a - b);
    const q1 = quantile(sortedPrices, 0.25);
    const q3 = quantile(sortedPrices, 0.75);
    const iqr = q3 - q1;
    const med = median(prices);
    const mad = median(prices.map((p) => Math.abs(p - med)));

    const outlierIds = [];
    for (const s of sales) {
      const p = s.sale_price;
      const iqrOutlier = iqr > 0 && (p < q1 - 1.5 * iqr || p > q3 + 1.5 * iqr);
      const madOutlier = mad > 0 && Math.abs(p - med) / (1.4826 * mad) > 2.8;
      if (iqrOutlier || madOutlier) {
        outlierIds.push(s.id);
      }
    }

    if (outlierIds.length > 0) {
      hasOutliers = true;
      const msg = `Price outlier(s) detected (${outlierIds.join(", ")}); comps weighting and linear slopes may diverge.`;
      warnings.push(msg);
      extrapolationWarnings.push(msg);
    }
  }

  if (n >= 2 && priceCv > 0.45) {
    const msg = `High sale price dispersion (CV = ${(priceCv * 100).toFixed(1)}%); wider uncertainty band expected.`;
    warnings.push(msg);
    if (!hasOutliers) {
      extrapolationWarnings.push(msg);
    }
  }

  return {
    warnings,
    extrapolationWarnings,
    ageRange: [minAge, maxAge],
    storageRange: [minStorage, maxStorage],
    hasOutliers,
    hasDuplicates,
    isCollinear,
    priceCv,
  };
}

export function validateInputs(sales, listing) {
  const errors = [];
  const warnings = [];
  const fieldErrors = {};

  if (!listing) {
    errors.push("Target listing is required.");
    return { errors, warnings, fieldErrors };
  }

  const tAge = listing.age_months;
  const tStorage = listing.storage_gb;
  const tCond =
    listing.condition_factor == null
      ? DEFAULT_CONDITION_FACTOR
      : listing.condition_factor;
  const tBatt =
    listing.battery_pct == null ? DEFAULT_BATTERY_PCT : listing.battery_pct;

  if (!isFiniteNumber(tAge)) {
    const msg = "Target listing: age_months must be a finite number.";
    errors.push(msg);
    fieldErrors.age_months = "Enter a valid finite number >= 0.";
  } else if (tAge < 0) {
    const msg = `Target listing: age_months cannot be negative (got ${tAge}).`;
    errors.push(msg);
    fieldErrors.age_months = "Age cannot be negative.";
  }

  if (!isFiniteNumber(tStorage)) {
    const msg = "Target listing: storage_gb must be a finite number.";
    errors.push(msg);
    fieldErrors.storage_gb = "Enter a valid storage size > 0 GB.";
  } else if (tStorage <= 0) {
    const msg = `Target listing: storage_gb must be greater than 0 (got ${tStorage}).`;
    errors.push(msg);
    fieldErrors.storage_gb = "Storage must be > 0 GB.";
  }

  if (!isFiniteNumber(tCond)) {
    const msg = "Target listing: condition_factor must be a finite number.";
    errors.push(msg);
    fieldErrors.condition_factor = "Enter a finite number in (0, 2.0].";
  } else if (tCond <= 0 || tCond > 2.0) {
    const msg = `Target listing: condition_factor must be in (0, 2.0] (got ${tCond}).`;
    errors.push(msg);
    fieldErrors.condition_factor = "Condition must be > 0 and <= 2.0.";
  }

  if (!isFiniteNumber(tBatt)) {
    const msg = "Target listing: battery_pct must be a finite number.";
    errors.push(msg);
    fieldErrors.battery_pct = "Enter a finite percentage (0-100).";
  } else if (tBatt < 0 || tBatt > 100) {
    const msg = `Target listing: battery_pct must be within 0..100 (got ${tBatt}).`;
    errors.push(msg);
    fieldErrors.battery_pct = "Battery health must be 0-100%.";
  }

  if (!Array.isArray(sales)) {
    errors.push("Historical sales collection must be an array.");
    return { errors, warnings, fieldErrors };
  }

  const validSales = [];
  sales.forEach((row, idx) => {
    const rowId = row?.id ?? `row-${idx + 1}`;
    const rAge = row?.age_months;
    const rStorage = row?.storage_gb;
    const rPrice = row?.sale_price;
    const rCond =
      row?.condition_factor == null
        ? DEFAULT_CONDITION_FACTOR
        : row.condition_factor;
    const rBatt =
      row?.battery_pct == null ? DEFAULT_BATTERY_PCT : row.battery_pct;

    let rowOk = true;

    if (!isFiniteNumber(rPrice)) {
      errors.push(`Sale ${rowId}: sale_price must be a finite number.`);
      rowOk = false;
    } else if (rPrice <= 0) {
      errors.push(`Sale ${rowId}: sale_price must be > 0 (got ${rPrice}).`);
      rowOk = false;
    }

    if (!isFiniteNumber(rAge)) {
      errors.push(`Sale ${rowId}: age_months must be a finite number.`);
      rowOk = false;
    } else if (rAge < 0) {
      errors.push(`Sale ${rowId}: age_months cannot be negative (got ${rAge}).`);
      rowOk = false;
    }

    if (!isFiniteNumber(rStorage)) {
      errors.push(`Sale ${rowId}: storage_gb must be a finite number.`);
      rowOk = false;
    } else if (rStorage <= 0) {
      errors.push(`Sale ${rowId}: storage_gb must be > 0 (got ${rStorage}).`);
      rowOk = false;
    }

    if (!isFiniteNumber(rCond)) {
      errors.push(`Sale ${rowId}: condition_factor must be a finite number.`);
      rowOk = false;
    } else if (rCond <= 0 || rCond > 2.0) {
      errors.push(
        `Sale ${rowId}: condition_factor must be in (0, 2.0] (got ${rCond}).`
      );
      rowOk = false;
    }

    if (!isFiniteNumber(rBatt)) {
      errors.push(`Sale ${rowId}: battery_pct must be a finite number.`);
      rowOk = false;
    } else if (rBatt < 0 || rBatt > 100) {
      errors.push(
        `Sale ${rowId}: battery_pct must be within 0..100 (got ${rBatt}).`
      );
      rowOk = false;
    }

    if (rowOk) {
      validSales.push(normalizeSale(row, idx));
    }
  });

  if (errors.length === 0) {
    const normListing = normalizeListing(listing);
    const diag = detectDatasetDiagnostics(validSales, normListing);
    warnings.push(...diag.warnings);
  }

  return { errors, warnings, fieldErrors };
}

function formatSignedTerm(coef, name, decimals = 2) {
  const sign = coef >= 0 ? "+" : "-";
  return ` ${sign} ${Math.abs(coef).toFixed(decimals)}*${name}`;
}

function filterValidSales(sales) {
  return (sales ?? [])
    .map((s, i) => ({ raw: s, idx: i }))
    .filter(
      ({ raw }) =>
        isFiniteNumber(raw?.sale_price) &&
        raw.sale_price > 0 &&
        isFiniteNumber(raw?.age_months) &&
        raw.age_months >= 0 &&
        isFiniteNumber(raw?.storage_gb) &&
        raw.storage_gb > 0
    )
    .map(({ raw, idx }) => normalizeSale(raw, idx));
}

export function estimateRidgeLinear(
  sales,
  listing,
  ridgeLambda = DEFAULT_RIDGE_LAMBDA
) {
  const normListing = normalizeListing(listing);
  const validSales = filterValidSales(sales);
  const notes = [];

  if (validSales.length === 0) {
    const b0 = 45000;
    const bAge = -1100;
    const bStor = 25;
    const bCond = 18000;
    const bBatt = 180;
    const rawPred =
      b0 +
      bAge * normListing.age_months +
      bStor * normListing.storage_gb +
      bCond * (normListing.condition_factor - 1) +
      bBatt * (normListing.battery_pct - 90);
    notes.push("Fallback baseline used (0 valid historical sales).");
    return {
      method: "Ridge Linear Formula",
      formula_str:
        "Price (₹) = max(0, 45000.00 - 1100.00*age_months + 25.00*storage_gb + 18000.00*(condition - 1.0) + 180.00*(battery - 90)) [Fallback]",
      estimated_price: roundTo(Math.max(0, rawPred), 2),
      mae: 0,
      coefficients: {
        intercept: b0,
        age_months: bAge,
        storage_gb: bStor,
        condition_factor: bCond,
        battery_pct: bBatt,
      },
      notes,
    };
  }

  if (validSales.length < 2) {
    notes.push(
      "Single historical sample; Ridge intercept anchors to observed sale price."
    );
  }

  const featureRows = validSales.map((s) => [
    s.age_months,
    s.storage_gb,
    s.condition_factor,
    s.battery_pct,
  ]);
  const targets = validSales.map((s) => s.sale_price);
  const [b0, weights] = fitStandardizedRidge(featureRows, targets, ridgeLambda);
  const [wAge, wStor, wCond, wBatt] = weights;

  const rawPred =
    b0 +
    wAge * normListing.age_months +
    wStor * normListing.storage_gb +
    wCond * normListing.condition_factor +
    wBatt * normListing.battery_pct;

  const absErrors = validSales.map((s) => {
    const predI = Math.max(
      0,
      b0 +
        wAge * s.age_months +
        wStor * s.storage_gb +
        wCond * s.condition_factor +
        wBatt * s.battery_pct
    );
    return Math.abs(s.sale_price - predI);
  });

  const formulaStr =
    `Price (₹) = ${b0.toFixed(2)}` +
    formatSignedTerm(wAge, "age_months", 2) +
    formatSignedTerm(wStor, "storage_gb", 2) +
    formatSignedTerm(wCond, "condition", 2) +
    formatSignedTerm(wBatt, "battery_pct", 2);

  return {
    method: "Ridge Linear Formula",
    formula_str: formulaStr,
    estimated_price: roundTo(Math.max(0, rawPred), 2),
    mae: roundTo(mean(absErrors), 2),
    coefficients: {
      intercept: roundTo(b0, 4),
      age_months: roundTo(wAge, 4),
      storage_gb: roundTo(wStor, 4),
      condition_factor: roundTo(wCond, 4),
      battery_pct: roundTo(wBatt, 4),
      lambda: roundTo(Number(ridgeLambda), 4),
    },
    notes,
  };
}

function predictLogCompsPoint({
  targetAge,
  targetStorage,
  targetCond,
  c0,
  cAge,
  cStor,
  meanCond,
  compsPool,
  ageScale,
  storageScale,
}) {
  const exponent = Math.max(
    -20,
    Math.min(20, c0 + cAge * targetAge + cStor * targetStorage)
  );
  const baseExp = Math.exp(exponent);
  const condRatio = targetCond / Math.max(meanCond, 0.1);
  const condAdjustedExp = baseExp * condRatio;

  if (!compsPool.length) {
    return [Math.max(0, condAdjustedExp), 0];
  }

  const weights = [];
  const adjPrices = [];
  for (const comp of compsPool) {
    const dAge = (targetAge - comp.age_months) / ageScale;
    const dStor = (targetStorage - comp.storage_gb) / storageScale;
    const w = Math.exp(-0.5 * (dAge * dAge + dStor * dStor));
    const compCondAdj =
      comp.sale_price * (targetCond / Math.max(comp.condition_factor, 0.1));
    weights.push(w);
    adjPrices.push(compCondAdj);
  }

  const totalW = weights.reduce((acc, w) => acc + w, 0);
  const maxW = Math.max(...weights);
  if (totalW <= 1e-12) {
    return [Math.max(0, condAdjustedExp), 0];
  }

  const compsPrice =
    weights.reduce((acc, w, i) => acc + w * adjPrices[i], 0) / totalW;
  const alpha = 0.25 * maxW;
  const blended = (1 - alpha) * condAdjustedExp + alpha * compsPrice;
  return [Math.max(0, blended), alpha];
}

export function estimateLogDepreciationComps(sales, listing) {
  const normListing = normalizeListing(listing);
  const validSales = filterValidSales(sales);
  const notes = [];

  if (validSales.length < 2) {
    if (validSales.length === 1) {
      const ref = validSales[0];
      const ageDiff = normListing.age_months - ref.age_months;
      const storRatio = Math.log(
        Math.max(normListing.storage_gb, 1) / Math.max(ref.storage_gb, 1)
      );
      const decayRate = -0.036;
      const condRatio =
        normListing.condition_factor / Math.max(ref.condition_factor, 0.1);
      const estRaw =
        ref.sale_price *
        Math.exp(decayRate * ageDiff + 0.12 * storRatio) *
        condRatio;
      notes.push("Fallback exponential decay used (< 2 valid historical sales).");
      return {
        method: "Log-Depreciation + Comps",
        formula_str: `Price (₹) = ${ref.sale_price.toFixed(2)} * exp(-0.0360*Δage) * (condition/${ref.condition_factor.toFixed(2)}) [Fallback]`,
        estimated_price: roundTo(Math.max(0, estRaw), 2),
        mae: 0,
        coefficients: {
          anchor_price: roundTo(ref.sale_price, 4),
          age_decay_rate: decayRate,
        },
        notes,
      };
    }

    const estRaw =
      60000 *
      Math.exp(
        -0.036 * normListing.age_months + 0.0007 * normListing.storage_gb
      ) *
      normListing.condition_factor;
    notes.push(
      "Fallback baseline exponential curve used (0 valid historical sales)."
    );
    return {
      method: "Log-Depreciation + Comps",
      formula_str:
        "Price (₹) = 60000.00 * exp(-0.0360*age_months + 0.0007*storage_gb) * condition [Fallback]",
      estimated_price: roundTo(Math.max(0, estRaw), 2),
      mae: 0,
      coefficients: {
        intercept_log: roundTo(Math.log(60000), 4),
        age_months: -0.036,
        storage_gb: 0.0007,
      },
      notes,
    };
  }

  const logPrices = validSales.map((s) => Math.log(Math.max(s.sale_price, 1)));
  const featureRows = validSales.map((s) => [s.age_months, s.storage_gb]);
  const [c0, slopes] = fitStandardizedRidge(featureRows, logPrices, 1e-3);
  const [cAge, cStor] = slopes;

  const meanCond = mean(validSales.map((s) => s.condition_factor));
  const ageScale = Math.max(std(validSales.map((s) => s.age_months)), 6);
  const storageScale = Math.max(std(validSales.map((s) => s.storage_gb)), 64);

  const [estRaw, blendAlpha] = predictLogCompsPoint({
    targetAge: normListing.age_months,
    targetStorage: normListing.storage_gb,
    targetCond: normListing.condition_factor,
    c0,
    cAge,
    cStor,
    meanCond,
    compsPool: validSales,
    ageScale,
    storageScale,
  });

  const absErrors = validSales.map((s, idx) => {
    const looPool = [
      ...validSales.slice(0, idx),
      ...validSales.slice(idx + 1),
    ];
    const [predI] = predictLogCompsPoint({
      targetAge: s.age_months,
      targetStorage: s.storage_gb,
      targetCond: s.condition_factor,
      c0,
      cAge,
      cStor,
      meanCond,
      compsPool: looPool,
      ageScale,
      storageScale,
    });
    return Math.abs(s.sale_price - predI);
  });

  if (blendAlpha >= 0.12) {
    notes.push(
      `Anchored ${(blendAlpha * 100).toFixed(0)}% toward nearby historical comps.`
    );
  } else {
    notes.push(
      `Sparse nearby comps (${(blendAlpha * 100).toFixed(0)}% blend); driven by exponential curve.`
    );
  }

  const baseAnchor = Math.exp(Math.max(-20, Math.min(20, c0)));
  const ageSign = cAge >= 0 ? "+" : "";
  const storSign = cStor >= 0 ? "+" : "";
  const formulaStr = `Price (₹) = ${baseAnchor.toFixed(2)} * exp(${ageSign}${cAge.toFixed(4)}*age_months ${storSign}${cStor.toFixed(5)}*storage_gb) * (condition/${meanCond.toFixed(2)}) [+comps]`;

  return {
    method: "Log-Depreciation + Comps",
    formula_str: formulaStr,
    estimated_price: roundTo(Math.max(0, estRaw), 2),
    mae: roundTo(mean(absErrors), 2),
    coefficients: {
      intercept_log: roundTo(c0, 5),
      age_months: roundTo(cAge, 5),
      storage_gb: roundTo(cStor, 6),
      mean_condition: roundTo(meanCond, 4),
      comps_blend_alpha: roundTo(blendAlpha, 4),
    },
    notes,
  };
}

export function compareEstimates(methodA, methodB, sales, listing) {
  const normListing = normalizeListing(listing);
  const validSales = filterValidSales(sales);

  const priceA = Number(methodA.estimated_price);
  const priceB = Number(methodB.estimated_price);
  const absDiff = roundTo(Math.abs(priceA - priceB), 2);
  const midpoint = (priceA + priceB) / 2;

  let pctDiff = 0;
  if (midpoint > 0) {
    pctDiff = roundTo((absDiff / midpoint) * 100, 2);
  } else if (absDiff > 0) {
    pctDiff = 100;
  }

  let agreementLevel = "High Agreement";
  if (pctDiff > 20) {
    agreementLevel = "Wide Divergence";
  } else if (pctDiff > 8) {
    agreementLevel = "Moderate Divergence";
  }

  const diag = detectDatasetDiagnostics(validSales, normListing);
  const reasons = [];

  const paStr = formatInr(priceA);
  const pbStr = formatInr(priceB);
  const diffStr = formatInr(absDiff);

  if (agreementLevel === "High Agreement") {
    reasons.push(
      `Both models closely agree (${paStr} vs. ${pbStr}; ${diffStr} or ${pctDiff.toFixed(1)}% spread <= 8% threshold).`
    );
  } else if (agreementLevel === "Moderate Divergence") {
    reasons.push(
      `The two formulas show moderate divergence (${paStr} vs. ${pbStr}; ${diffStr} or ${pctDiff.toFixed(1)}% spread between 8% and 20%).`
    );
  } else {
    reasons.push(
      `The two formulas diverge widely (${paStr} vs. ${pbStr}; ${diffStr} or ${pctDiff.toFixed(1)}% spread > 20%).`
    );
  }

  if (diag.ageRange && diag.storageRange) {
    const inAge =
      normListing.age_months >= diag.ageRange[0] &&
      normListing.age_months <= diag.ageRange[1];
    const inStorage =
      normListing.storage_gb >= diag.storageRange[0] &&
      normListing.storage_gb <= diag.storageRange[1];
    if (inAge && inStorage) {
      reasons.push(
        `Target specs (${normListing.age_months.toFixed(0)} mo, ${normListing.storage_gb.toFixed(0)} GB) fall inside historical coverage (${diag.ageRange[0].toFixed(0)}–${diag.ageRange[1].toFixed(0)} mo, ${diag.storageRange[0].toFixed(0)}–${diag.storageRange[1].toFixed(0)} GB), where linear depreciation and exponential decay track each other closely.`
      );
    } else {
      reasons.push(
        `Target specs (${normListing.age_months.toFixed(0)} mo, ${normListing.storage_gb.toFixed(0)} GB) extrapolate beyond observed historical bounds: Ridge Linear continues shifting at a constant ₹/unit slope (and can floor at ₹0), whereas Log-Depreciation decays multiplicatively and tapers asymmetrically.`
      );
    }
  }

  if (validSales.length < 4) {
    reasons.push(
      `With only ${validSales.length} historical record(s), L2 regularization shrinks Ridge slopes more conservatively while the exponential comps model relies on limited anchors.`
    );
  }

  if (diag.hasOutliers || diag.priceCv > 0.45) {
    reasons.push(
      "Spread or outlier sales in the dataset amplify curvature differences between linear additive weights (including battery_pct) and log-space multiplicative comps."
    );
  } else if (priceA !== priceB) {
    const higher =
      priceA > priceB ? "Ridge Linear" : "Log-Depreciation + Comps";
    reasons.push(
      `${higher} prices slightly higher here due to how battery_pct (${normListing.battery_pct.toFixed(0)}%) and condition (${normListing.condition_factor.toFixed(2)}) interact with nearby comps.`
    );
  }

  return {
    abs_diff: absDiff,
    pct_diff: pctDiff,
    agreement_level: agreementLevel,
    extrapolation_warnings: diag.extrapolationWarnings,
    agreement_explanation: reasons.join(" "),
    midpoint_price: roundTo(midpoint, 2),
  };
}

export function computeConfidenceBand(sales, ensemblePrice) {
  const prices = (sales ?? [])
    .map((s) => s?.sale_price)
    .filter((p) => typeof p === 'number' && Number.isFinite(p) && p > 0);
  const n = prices.length;

  let spread;
  if (n < 3) {
    spread = ensemblePrice * 0.15;
  } else {
    const meanP = prices.reduce((a, b) => a + b, 0) / n;
    const residuals = prices.map((p) => p - meanP);
    const variance = residuals.reduce((a, r) => a + r * r, 0) / n;
    const se = (Math.sqrt(variance) / Math.sqrt(n)) || (Math.sqrt(variance) * 0.5);
    spread = Math.max(se * 1.28, ensemblePrice * 0.05);
  }

  const minGap = ensemblePrice * 0.02;
  const priceLow = roundTo(Math.max(0, Math.min(ensemblePrice - spread, ensemblePrice - minGap)), 2);
  const priceHigh = roundTo(Math.max(ensemblePrice + spread, ensemblePrice + minGap), 2);
  return [priceLow, priceHigh];
}

export function computeAttribution(sales, listing, ensemblePrice) {
  const DEFAULT_COND = 1.0;
  const DEFAULT_BATT = 90.0;

  const validSales = (sales ?? []).filter(
    (s) =>
      typeof s?.sale_price === 'number' && s.sale_price > 0 &&
      typeof s?.age_months === 'number' && s.age_months >= 0 &&
      typeof s?.storage_gb === 'number' && s.storage_gb > 0
  );
  const n = validSales.length;

  if (n === 0) {
    return {
      base_comp_inr: roundTo(ensemblePrice, 2),
      age_delta_inr: 0,
      storage_delta_inr: 0,
      condition_delta_inr: 0,
      battery_delta_inr: 0,
    };
  }

  const sortedAges = [...validSales.map((s) => s.age_months)].sort((a, b) => a - b);
  const sortedStorage = [...validSales.map((s) => s.storage_gb)].sort((a, b) => a - b);
  const sortedConds = [...validSales.map((s) => s.condition_factor ?? DEFAULT_COND)].sort((a, b) => a - b);
  const sortedBatts = [...validSales.map((s) => s.battery_pct ?? DEFAULT_BATT)].sort((a, b) => a - b);

  function medianOf(arr) {
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 === 1 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
  }

  const medAge = medianOf(sortedAges);
  const medStorage = medianOf(sortedStorage);
  const medCond = medianOf(sortedConds);
  const medBatt = medianOf(sortedBatts);

  // Fit Ridge to get marginal ₹/unit weights
  const featureRows = validSales.map((s) => [
    s.age_months,
    s.storage_gb,
    s.condition_factor ?? DEFAULT_COND,
    s.battery_pct ?? DEFAULT_BATT,
  ]);
  const targets = validSales.map((s) => s.sale_price);
  const [, weights] = fitStandardizedRidge(featureRows, targets, DEFAULT_RIDGE_LAMBDA);
  const [wAge, wStor, wCond, wBatt] = weights;

  const listingCond = listing?.condition_factor ?? DEFAULT_COND;
  const listingBatt = listing?.battery_pct ?? DEFAULT_BATT;

  const ageDelta = roundTo(wAge * ((listing?.age_months ?? medAge) - medAge), 2);
  const storDelta = roundTo(wStor * ((listing?.storage_gb ?? medStorage) - medStorage), 2);
  const condDelta = roundTo(wCond * (listingCond - medCond), 2);
  const battDelta = roundTo(wBatt * (listingBatt - medBatt), 2);
  const base = roundTo(ensemblePrice - ageDelta - storDelta - condDelta - battDelta, 2);

  return {
    base_comp_inr: base,
    age_delta_inr: ageDelta,
    storage_delta_inr: storDelta,
    condition_delta_inr: condDelta,
    battery_delta_inr: battDelta,
  };
}

export function evaluateValuation(
  sales,
  listing,
  ridgeLambda = DEFAULT_RIDGE_LAMBDA
) {
  const validation = validateInputs(sales, listing);
  const salesList = Array.isArray(sales) ? sales : [];

  if (validation.errors.length > 0) {
    return {
      valid: false,
      errors: validation.errors,
      warnings: validation.warnings,
      method_a: null,
      method_b: null,
      comparison: null,
      sample_count: salesList.length,
    };
  }

  const methodA = estimateRidgeLinear(salesList, listing, ridgeLambda);
  const methodB = estimateLogDepreciationComps(salesList, listing);
  const comparison = compareEstimates(methodA, methodB, salesList, listing);

  const ensemblePrice = roundTo(
    (methodA.estimated_price + methodB.estimated_price) / 2,
    2
  );
  const [priceLow, priceHigh] = computeConfidenceBand(salesList, ensemblePrice);
  const attribution = computeAttribution(salesList, listing, ensemblePrice);

  return {
    valid: true,
    errors: [],
    warnings: validation.warnings,
    method_a: methodA,
    method_b: methodB,
    comparison,
    sample_count: salesList.length,
    ensemble_price: ensemblePrice,
    price_low: priceLow,
    price_high: priceHigh,
    attribution,
  };
}
