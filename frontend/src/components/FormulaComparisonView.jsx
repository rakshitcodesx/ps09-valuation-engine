import { useEffect, useMemo, useState } from 'react';
import { formatInr } from '../lib/localEstimator';
import { PixelCornerAccent } from './PixelBackdrop';

function getAgreementPillStyle(agreementLevel, isValid) {
  if (!isValid) {
    return 'bg-[#FFE4E6] text-[#9F1239]';
  }
  if (agreementLevel === 'High Agreement') {
    return 'bg-[#D1FAE5] text-[#065F46]';
  }
  if (agreementLevel === 'Moderate Divergence') {
    return 'bg-[#FEF3C7] text-[#92400E]';
  }
  return 'bg-[#FFE4E6] text-[#9F1239]';
}

function computeTrainingRange(sales) {
  const validRows = (sales ?? []).filter(
    (r) =>
      Number.isFinite(r?.age_months) &&
      r.age_months >= 0 &&
      Number.isFinite(r?.storage_gb) &&
      r.storage_gb > 0 &&
      Number.isFinite(r?.sale_price) &&
      r.sale_price > 0
  );
  if (validRows.length === 0) return 'No valid rows';
  const ages = validRows.map((r) => r.age_months);
  const gbs = validRows.map((r) => r.storage_gb);
  const ageStr =
    Math.min(...ages) === Math.max(...ages)
      ? `${Math.min(...ages)}m`
      : `${Math.min(...ages)}–${Math.max(...ages)}m`;
  const gbStr =
    Math.min(...gbs) === Math.max(...gbs)
      ? `${Math.min(...gbs)}GB`
      : `${Math.min(...gbs)}–${Math.max(...gbs)}GB`;
  return `${ageStr} · ${gbStr}`;
}

function findNearestCompsSummary(sales, listing) {
  const validRows = (sales ?? []).filter(
    (r) =>
      Number.isFinite(r?.age_months) &&
      r.age_months >= 0 &&
      Number.isFinite(r?.storage_gb) &&
      r.storage_gb > 0 &&
      Number.isFinite(r?.sale_price) &&
      r.sale_price > 0
  );
  if (
    validRows.length === 0 ||
    !listing ||
    !Number.isFinite(listing.age_months) ||
    !Number.isFinite(listing.storage_gb)
  ) {
    return '—';
  }

  const sorted = [...validRows]
    .map((row) => {
      const dAge = (listing.age_months - row.age_months) / 6;
      const dGb = (listing.storage_gb - row.storage_gb) / 128;
      return {
        row,
        dist: Math.sqrt(dAge * dAge + dGb * dGb),
      };
    })
    .sort((a, b) => a.dist - b.dist);

  const top = sorted.slice(0, 2).map((item) => formatInr(item.row.sale_price));
  return top.join(' / ');
}

// ---------------------------------------------------------------------------
// Attribution waterfall bar chart (rendered inside the modal)
// ---------------------------------------------------------------------------

const ATTRIBUTION_ROWS = [
  { key: 'base_comp_inr',      label: 'BASE COMP',  neutral: true },
  { key: 'age_delta_inr',      label: 'AGE' },
  { key: 'storage_delta_inr',  label: 'STORAGE' },
  { key: 'condition_delta_inr',label: 'CONDITION' },
  { key: 'battery_delta_inr',  label: 'BATTERY' },
];

function AttributionWaterfall({ attribution, ensemblePrice }) {
  if (!attribution) return null;

  const deltas = ATTRIBUTION_ROWS.filter((r) => !r.neutral).map((r) => ({
    ...r,
    value: attribution[r.key] ?? 0,
  }));

  const maxAbs = Math.max(1, ...deltas.map((d) => Math.abs(d.value)));

  return (
    <div className="mt-3 space-y-1.5">
      {/* Ensemble total */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/60 uppercase">
          ENSEMBLE FAIR VALUE
        </span>
        <span className="font-mono-num text-sm font-bold tabular-nums text-[#0E1113]">
          {formatInr(ensemblePrice)}
        </span>
      </div>

      {/* Base anchor */}
      <div className="flex items-center gap-2">
        <span className="w-20 shrink-0 font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/60 uppercase">
          BASE COMP
        </span>
        <div className="h-5 flex-1 bg-[#DCE5DE]" />
        <span className="w-24 text-right font-mono-num text-xs font-semibold tabular-nums text-[#0E1113]">
          {formatInr(attribution.base_comp_inr ?? 0)}
        </span>
      </div>

      {/* Delta rows */}
      {deltas.map(({ key, label, value }) => {
        const pct = Math.abs(value) / maxAbs;
        const isPos = value >= 0;
        return (
          <div key={key} className="flex items-center gap-2">
            <span className="w-20 shrink-0 font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/60 uppercase">
              {label}
            </span>
            <div className="relative flex-1 h-5 bg-[#DCE5DE]">
              {value !== 0 ? (
                <div
                  className={`absolute top-0 h-full ${isPos ? 'left-0 bg-[#A2C3CA]' : 'right-0 bg-[#0E1113]'}`}
                  style={{ width: `${Math.round(pct * 100)}%` }}
                />
              ) : null}
            </div>
            <span
              className={`w-24 text-right font-mono-num text-xs font-semibold tabular-nums ${
                isPos ? 'text-[#065F46]' : 'text-[#9F1239]'
              }`}
            >
              {isPos ? '+' : ''}{formatInr(value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function FormulaComparisonView({
  isOpen = false,
  onClose,
  result = null,
  listing = null,
  sales = [],
}) {
  const [showJson, setShowJson] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const isValid = Boolean(result?.valid);
  const methodA = result?.method_a ?? null;
  const methodB = result?.method_b ?? null;
  const comparison = result?.comparison ?? null;
  const errors = result?.errors ?? [];
  const attribution = result?.attribution ?? null;
  const ensemblePrice = result?.ensemble_price ?? null;
  const priceLow = result?.price_low ?? null;
  const priceHigh = result?.price_high ?? null;

  const allWarnings = useMemo(() => {
    const ext = result?.comparison?.extrapolation_warnings ?? [];
    const warns = result?.warnings ?? [];
    const merged = [...ext];
    for (const w of warns) {
      if (!merged.includes(w)) merged.push(w);
    }
    return merged;
  }, [result]);

  const trainingRange = useMemo(() => computeTrainingRange(sales), [sales]);
  const nearestCompsText = useMemo(
    () => findNearestCompsSummary(sales, listing),
    [sales, listing]
  );

  if (!isOpen) return null;

  const agreementLabel = isValid
    ? comparison?.agreement_level ?? 'Pending'
    : 'Invalid Inputs';
  const pillStyle = getAgreementPillStyle(comparison?.agreement_level, isValid);

  const blendAlpha = methodB?.coefficients?.comps_blend_alpha;
  const decayRate = methodB?.coefficients?.age_months;

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1113]/40 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-comparison-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl space-y-3 overflow-y-auto border border-[#C2D0C6] bg-[#E9EFEA] p-4 shadow-2xl sm:p-5"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C2D0C6] pb-3">
          <h2
            id="model-comparison-modal-title"
            className="font-mono-num text-xs font-semibold tracking-wider text-[#0E1113] uppercase"
          >
            [ 03 // MODEL COMPARISON ]
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowJson((prev) => !prev)}
              className={`border px-3 py-1 font-mono-num text-xs font-semibold uppercase transition-colors ${
                showJson
                  ? 'border-[#0E1113] bg-[#0E1113] text-white'
                  : 'border-[#C2D0C6] bg-white text-[#0E1113] hover:bg-[#A2C3CA]'
              }`}
            >
              {showJson ? 'HIDE JSON' : 'VIEW JSON'}
            </button>
            <button
              type="button"
              aria-label="Close model comparison modal"
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center border border-[#C2D0C6] bg-white font-mono-num text-base font-bold leading-none text-[#0E1113] transition-colors hover:border-[#0E1113] hover:bg-[#0E1113] hover:text-white"
            >
              ×
            </button>
          </div>
        </div>

        {showJson ? (
          <pre className="max-h-60 overflow-auto border border-[#C2D0C6] bg-[#0E1113] p-3 font-mono-num text-xs leading-relaxed text-[#A2C3CA]">
            <code>
              {JSON.stringify(
                {
                  listing,
                  sales_count: sales.length,
                  response: result,
                },
                null,
                2
              )}
            </code>
          </pre>
        ) : null}

        {/* Side-by-side Model Cards */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Method A: Glacier Card */}
          <article className="relative border border-[#C2D0C6] bg-[#A2C3CA] p-4 text-[#0E1113]">
            <PixelCornerAccent color="#0E1113" />
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="font-mono-num text-xs font-bold tracking-wider uppercase">
                METHOD A
              </span>
              <span className="font-mono-num text-xs font-semibold">
                MAE {isValid && methodA ? formatInr(methodA.mae) : '—'}
              </span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold">
              {methodA?.method ?? 'Ridge Linear Formula'}
            </h3>
            <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
              {isValid && methodA ? formatInr(methodA.estimated_price) : 'Blocked'}
            </div>
            <div className="mt-3 bg-[#0E1113] p-2.5 font-mono-num text-xs leading-snug text-white break-words">
              {isValid && methodA
                ? methodA.formula_str
                : 'Fix validation errors to solve Ridge weights.'}
            </div>
          </article>

          {/* Method B: Obsidian Card */}
          <article className="relative border border-[#C2D0C6] bg-[#0E1113] p-4 text-white">
            <PixelCornerAccent color="#A2C3CA" />
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="font-mono-num text-xs font-bold tracking-wider text-[#A2C3CA] uppercase">
                METHOD B
              </span>
              <span className="font-mono-num text-xs font-semibold text-white/80">
                MAE {isValid && methodB ? formatInr(methodB.mae) : '—'}
              </span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold">
              {methodB?.method ?? 'Log-Depreciation + Comps'}
            </h3>
            <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
              {isValid && methodB ? formatInr(methodB.estimated_price) : 'Blocked'}
            </div>
            <div className="mt-3 border border-[#C2D0C6]/25 bg-white/5 p-2.5 font-mono-num text-xs leading-snug text-[#A2C3CA] break-words">
              {isValid && methodB ? (
                <>
                  <div>{methodB.formula_str}</div>
                  <div className="mt-1.5 text-[11px] text-white/80">
                    Decay:{' '}
                    {typeof decayRate === 'number'
                      ? `${(decayRate * 100).toFixed(2)}%/mo`
                      : '—'}{' '}
                    · Comps:{' '}
                    {typeof blendAlpha === 'number'
                      ? `${(blendAlpha * 100).toFixed(0)}%`
                      : '0%'}
                  </div>
                </>
              ) : (
                'Fix validation errors to fit log-depreciation and comps.'
              )}
            </div>
          </article>
        </div>

        {/* Why This Price? — Factor Attribution Waterfall */}
        {isValid && attribution && ensemblePrice ? (
          <section className="relative border border-[#C2D0C6] bg-white p-4 sm:p-5">
            <PixelCornerAccent color="#0E1113" />
            <div className="mt-0.5 font-mono-num text-xs font-semibold tracking-wider text-[#0E1113]/70 uppercase">
              [ WHY THIS PRICE? // FACTOR ATTRIBUTION ]
            </div>
            {priceLow !== null && priceHigh !== null ? (
              <div className="mt-1 font-mono-num text-[10px] text-[#0E1113]/50 tabular-nums">
                80% confidence band:{' '}
                <span className="font-semibold text-[#0E1113]/70">
                  {formatInr(priceLow)} – {formatInr(priceHigh)}
                </span>
              </div>
            ) : null}
            <AttributionWaterfall
              attribution={attribution}
              ensemblePrice={ensemblePrice}
            />
          </section>
        ) : null}

        {/* Agreement & Divergence Analysis Card */}
        <section
          aria-labelledby="agreement-analysis-title"
          className="relative border border-[#C2D0C6] bg-white p-4 sm:p-5"
        >
          <PixelCornerAccent color="#0E1113" />

          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
            <h3
              id="agreement-analysis-title"
              className="font-display text-lg font-bold text-[#0E1113]"
            >
              Agreement &amp; Divergence Analysis
            </h3>
            <span
              className={`px-2.5 py-0.5 font-mono-num text-xs font-semibold uppercase ${pillStyle}`}
            >
              {agreementLabel}
            </span>
          </div>

          {isValid && comparison ? (
            <p className="mt-2.5 text-sm leading-relaxed text-[#0E1113]/85">
              {comparison.agreement_explanation}
            </p>
          ) : (
            <p className="mt-2.5 text-sm leading-relaxed text-[#9F1239]">
              Valuation paused until blocking input validation errors are resolved.
            </p>
          )}

          {/* 3 Dark Metric Tiles */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="bg-[#0E1113] p-3 text-white">
              <div className="font-mono-num text-[11px] font-semibold tracking-wider text-[#A2C3CA] uppercase">
                PRICE SPREAD
              </div>
              <div className="mt-1 font-mono-num text-sm font-bold tabular-nums">
                {isValid && comparison
                  ? `${formatInr(comparison.abs_diff)} (${comparison.pct_diff.toFixed(1)}%)`
                  : '—'}
              </div>
            </div>

            <div className="bg-[#0E1113] p-3 text-white">
              <div className="font-mono-num text-[11px] font-semibold tracking-wider text-[#A2C3CA] uppercase">
                TRAINING RANGE
              </div>
              <div className="mt-1 font-mono-num text-sm font-bold tabular-nums">
                {trainingRange}
              </div>
            </div>

            <div className="bg-[#0E1113] p-3 text-white">
              <div className="font-mono-num text-[11px] font-semibold tracking-wider text-[#A2C3CA] uppercase">
                NEAREST COMPS
              </div>
              <div className="mt-1 font-mono-num text-sm font-bold tabular-nums">
                {nearestCompsText}
              </div>
            </div>
          </div>

          {/* Conditional Edge-Case / Validation Alert Banners */}
          {!isValid && errors.length > 0 ? (
            <div
              role="alert"
              className="mt-3 border border-[#9F1239]/30 bg-[#FFE4E6] p-3 font-mono-num text-xs text-[#9F1239]"
            >
              <div className="font-bold uppercase">
                Blocking Validation Errors ({errors.length})
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {errors.map((err, idx) => (
                  <li key={`${err}-${idx}`}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {isValid && allWarnings.length > 0 ? (
            <div
              role="status"
              className="mt-3 border border-[#92400E]/30 bg-[#FEF3C7] p-3 font-mono-num text-xs text-[#92400E]"
            >
              <div className="font-bold uppercase">
                Edge-Case &amp; Extrapolation Caution ({allWarnings.length})
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {allWarnings.map((warn, idx) => (
                  <li key={`${warn}-${idx}`}>{warn}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
