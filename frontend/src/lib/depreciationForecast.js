import { evaluateValuation } from './localEstimator.js';

const FORECAST_HORIZONS = [
  { monthsOffset: 0, label: 'Current' },
  { monthsOffset: 3, label: '3M' },
  { monthsOffset: 6, label: '6M' },
  { monthsOffset: 9, label: '9M' },
  { monthsOffset: 12, label: '12M' },
];

function isValidSale(row) {
  return (
    typeof row?.age_months === 'number' &&
    Number.isFinite(row.age_months) &&
    row.age_months >= 0 &&
    typeof row?.storage_gb === 'number' &&
    Number.isFinite(row.storage_gb) &&
    row.storage_gb > 0 &&
    typeof row?.sale_price === 'number' &&
    Number.isFinite(row.sale_price) &&
    row.sale_price > 0
  );
}

export function formatInrCompact(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  const clamped = Math.max(0, amount);
  if (clamped >= 100000) {
    const lakhs = clamped / 100000;
    const formatted = Number.isInteger(lakhs) ? lakhs.toFixed(0) : lakhs.toFixed(1);
    return `₹${formatted}L`;
  }
  if (clamped >= 1000) {
    const thousands = clamped / 1000;
    const formatted =
      Math.abs(thousands - Math.round(thousands)) < 0.05
        ? Math.round(thousands).toString()
        : thousands.toFixed(1);
    return `₹${formatted}k`;
  }
  return `₹${Math.round(clamped)}`;
}

export function calculateDepreciationForecast({ sales, listing, valuationResult }) {
  if (!valuationResult) {
    return {
      status: 'empty',
      reason: 'ESTIMATE A PHONE TO VIEW DEPRECIATION FORECAST',
      points: [],
      currentPrice: null,
      est6m: null,
      est12m: null,
      dropPct12m: null,
      limitations: [],
    };
  }

  if (!valuationResult.valid) {
    return {
      status: 'error',
      reason: 'Resolve input validation errors to compute depreciation forecast.',
      points: [],
      currentPrice: null,
      est6m: null,
      est12m: null,
      dropPct12m: null,
      limitations: [],
    };
  }

  const validSales = (sales ?? []).filter(isValidSale);
  if (validSales.length < 2) {
    return {
      status: 'insufficient_data',
      reason:
        'At least 2 valid historical sales across different ages are required to project a depreciation curve.',
      points: [],
      currentPrice: null,
      est6m: null,
      est12m: null,
      dropPct12m: null,
      limitations: [],
    };
  }

  const ages = validSales.map((r) => r.age_months);
  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);

  if (maxAge - minAge < 1) {
    return {
      status: 'insufficient_data',
      reason:
        'Historical sales share the same age; add sales across varied ages to learn a depreciation curve.',
      points: [],
      currentPrice: null,
      est6m: null,
      est12m: null,
      dropPct12m: null,
      limitations: [],
    };
  }

  const currentPrice = Number(
    valuationResult?.comparison?.midpoint_price ??
      valuationResult?.method_b?.estimated_price ??
      valuationResult?.method_a?.estimated_price ??
      0
  );

  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      status: 'insufficient_data',
      reason:
        'Current estimated resale value is ₹0 or unavailable for a 12-month depreciation curve.',
      points: [],
      currentPrice: null,
      est6m: null,
      est12m: null,
      dropPct12m: null,
      limitations: [],
    };
  }

  const localBase = evaluateValuation(validSales, listing);
  const localMid0 = Number(localBase?.comparison?.midpoint_price ?? 0);
  const anchorRatio = localMid0 > 0 ? currentPrice / localMid0 : 1;

  let prevValue = currentPrice;
  let hadFlatClamp = false;
  const points = [];

  for (const horizon of FORECAST_HORIZONS) {
    if (horizon.monthsOffset === 0) {
      const rounded0 = Math.round(currentPrice * 100) / 100;
      points.push({
        label: horizon.label,
        monthsOffset: 0,
        ageMonths: Number(listing.age_months),
        price: rounded0,
      });
      prevValue = rounded0;
      continue;
    }

    const shiftedListing = {
      ...listing,
      age_months: Number(listing.age_months) + horizon.monthsOffset,
    };
    const shiftedEval = evaluateValuation(validSales, shiftedListing);
    const shiftedMid = Number(shiftedEval?.comparison?.midpoint_price ?? 0) * anchorRatio;

    let projected = Number.isFinite(shiftedMid) ? Math.max(0, shiftedMid) : prevValue;
    if (projected > prevValue) {
      projected = prevValue;
      hadFlatClamp = true;
    }
    projected = Math.round(projected * 100) / 100;
    prevValue = projected;

    points.push({
      label: horizon.label,
      monthsOffset: horizon.monthsOffset,
      ageMonths: shiftedListing.age_months,
      price: projected,
    });
  }

  const est6m = points[2]?.price ?? currentPrice;
  const est12m = points[4]?.price ?? currentPrice;
  const rawDrop =
    currentPrice > 0 ? ((currentPrice - est12m) / currentPrice) * 100 : 0;
  const dropPct12m = Math.max(0, Math.min(100, Math.round(rawDrop * 10) / 10));

  const limitations = [];
  if (validSales.length < 4) {
    limitations.push(
      `Small sample (${validSales.length} sales); 12M trend has higher variance.`
    );
  }
  const endAge = Number(listing.age_months) + 12;
  if (endAge > maxAge) {
    limitations.push(
      `12M horizon (${endAge.toFixed(0)}m) extrapolates beyond observed max age (${maxAge.toFixed(0)}m).`
    );
  }
  if (hadFlatClamp) {
    limitations.push(
      'Sparse or non-monotonic comps caused flat segments to be clamped non-increasing.'
    );
  }

  return {
    status: 'ready',
    reason: null,
    points,
    currentPrice: points[0].price,
    est6m,
    est12m,
    dropPct12m,
    limitations,
  };
}
