import { formatInr } from '../lib/localEstimator';
import { PixelCornerAccent } from './PixelBackdrop';

function getAgreementPillStyle(agreementLevel, isValid) {
  if (!isValid) return 'bg-[#FFE4E6] text-[#9F1239]';
  if (agreementLevel === 'High Agreement') return 'bg-[#D1FAE5] text-[#065F46]';
  if (agreementLevel === 'Moderate Divergence') return 'bg-[#FEF3C7] text-[#92400E]';
  return 'bg-[#FFE4E6] text-[#9F1239]';
}

export function TelemetryStrip({ sales = [], result = null, totalCached = null }) {
  const isValid = Boolean(result?.valid);
  const methodA = result?.method_a ?? null;
  const methodB = result?.method_b ?? null;
  const comparison = result?.comparison ?? null;
  const priceLow = result?.price_low ?? null;
  const priceHigh = result?.price_high ?? null;
  const ensemblePrice = result?.ensemble_price ?? null;

  const spreadText =
    isValid && comparison ? `Δ ${formatInr(comparison.abs_diff)}` : 'Δ —';
  const statusLabel = isValid
    ? comparison?.agreement_level ?? 'Pending'
    : 'Check Inputs';
  const pillStyle = getAgreementPillStyle(comparison?.agreement_level, isValid);

  const hasRange = isValid && priceLow !== null && priceHigh !== null;

  // Show filtered count vs total cached (e.g., "5 / 21")
  const salesCountLabel = totalCached !== null 
    ? `${sales.length} / ${totalCached}` 
    : String(sales.length);

  return (
    <section
      aria-label="Valuation telemetry summary"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* 1. Obsidian: PAST SALES */}
      <article className="relative rounded-none border border-[#C2D0C6] bg-[#0E1113] p-4 text-white">
        <PixelCornerAccent color="#A2C3CA" />
        <div className="mt-1 font-mono-num text-xs font-semibold tracking-wider text-[#A2C3CA]">
          [ PAST SALES ]
        </div>
        <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
          {salesCountLabel}
        </div>
        {hasRange ? (
          <div className="mt-2 font-mono-num text-[10px] text-[#A2C3CA]/70 tabular-nums">
            FAIR RANGE
            <div className="mt-0.5 font-semibold text-[#A2C3CA]">
              {formatInr(priceLow)} – {formatInr(priceHigh)}
            </div>
          </div>
        ) : (
          <div className="mt-2 font-mono-num text-[10px] text-[#A2C3CA]/40">FAIR RANGE —</div>
        )}
      </article>

      {/* 2. Glacier: METHOD A */}
      <article className="relative rounded-none border border-[#C2D0C6] bg-[#A2C3CA] p-4 text-[#0E1113]">
        <PixelCornerAccent color="#0E1113" />
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="font-mono-num text-xs font-semibold tracking-wider">
            [ METHOD A ]
          </span>
          <span className="bg-[#0E1113] px-2 py-0.5 font-mono-num text-[10px] font-semibold tracking-wider text-white">
            RIDGE
          </span>
        </div>
        <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
          {isValid && methodA ? formatInr(methodA.estimated_price) : '—'}
        </div>
        <div className="mt-2 font-mono-num text-[10px] text-[#0E1113]/50 tabular-nums">
          MAE {isValid && methodA ? formatInr(methodA.mae) : '—'}
        </div>
      </article>

      {/* 3. Obsidian: METHOD B */}
      <article className="relative rounded-none border border-[#C2D0C6] bg-[#0E1113] p-4 text-white">
        <PixelCornerAccent color="#A2C3CA" />
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="font-mono-num text-xs font-semibold tracking-wider text-[#A2C3CA]">
            [ METHOD B ]
          </span>
          <span className="bg-[#A2C3CA] px-2 py-0.5 font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]">
            LOG+COMPS
          </span>
        </div>
        <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
          {isValid && methodB ? formatInr(methodB.estimated_price) : '—'}
        </div>
        <div className="mt-2 font-mono-num text-[10px] text-[#A2C3CA]/60 tabular-nums">
          MAE {isValid && methodB ? formatInr(methodB.mae) : '—'}
        </div>
      </article>

      {/* 4. Glacier: AGREEMENT + ensemble */}
      <article className="relative rounded-none border border-[#C2D0C6] bg-[#A2C3CA] p-4 text-[#0E1113]">
        <PixelCornerAccent color="#0E1113" />
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="font-mono-num text-xs font-semibold tracking-wider">
            [ AGREEMENT ]
          </span>
          <span
            className={`px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase ${pillStyle}`}
          >
            {statusLabel}
          </span>
        </div>
        <div className="mt-2 font-mono-num text-2xl font-bold tabular-nums sm:text-3xl">
          {spreadText}
        </div>
        {isValid && ensemblePrice ? (
          <div className="mt-2 font-mono-num text-[10px] text-[#0E1113]/50 tabular-nums">
            ENSEMBLE{' '}
            <span className="font-semibold text-[#0E1113]/80">
              {formatInr(ensemblePrice)}
            </span>
          </div>
        ) : (
          <div className="mt-2 font-mono-num text-[10px] text-[#0E1113]/40">ENSEMBLE —</div>
        )}
      </article>
    </section>
  );
}
