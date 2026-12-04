import { useMemo } from 'react';
import {
  calculateDepreciationForecast,
  formatInrCompact,
} from '../lib/depreciationForecast';
import { formatInr } from '../lib/localEstimator';
import { PixelCornerAccent } from './PixelBackdrop';

const CHART_W = 760;
const CHART_H = 134;
const PAD = { top: 26, right: 28, bottom: 22, left: 58 };
const X_INSET = 28;
const PLOT_W = CHART_W - PAD.left - PAD.right - X_INSET * 2;
const PLOT_H = CHART_H - PAD.top - PAD.bottom;

function buildChartGeometry(points) {
  const prices = points.map((p) => p.price);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const baseAnchor = Math.max(prices[0] || 0, rawMax);
  const minSpan = Math.max(baseAnchor * 0.14, 2000);
  const span = Math.max(rawMax - rawMin, minSpan);
  const topPadding = span * 0.28;
  const bottomPadding = span * 0.18;

  const yMin = Math.max(0, rawMin - bottomPadding);
  const yMax = Math.max(yMin + 1000, rawMax + topPadding);
  const ySpan = yMax - yMin;

  const coords = points.map((pt, idx) => {
    const x =
      points.length > 1
        ? PAD.left + X_INSET + (idx / (points.length - 1)) * PLOT_W
        : PAD.left + X_INSET + PLOT_W / 2;
    const norm = (pt.price - yMin) / ySpan;
    const y = PAD.top + PLOT_H - norm * PLOT_H;
    return { ...pt, x, y };
  });

  const tickCount = 3;
  const yTicks = Array.from({ length: tickCount }, (_, i) => {
    const ratio = i / (tickCount - 1);
    const val = yMin + ratio * ySpan;
    const y = PAD.top + PLOT_H - ratio * PLOT_H;
    return { val, y, label: formatInrCompact(val) };
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const baselineY = PAD.top + PLOT_H;
  const areaPoints =
    coords.length > 0
      ? `${coords[0].x.toFixed(1)},${baselineY.toFixed(1)} ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},${baselineY.toFixed(1)}`
      : '';

  return { coords, yTicks, linePoints, areaPoints, baselineY };
}

export function DepreciationForecast({ sales = [], listing = null, valuationResult = null }) {
  const forecast = useMemo(
    () => calculateDepreciationForecast({ sales, listing, valuationResult }),
    [sales, listing, valuationResult]
  );

  const chart = useMemo(() => {
    if (forecast.status !== 'ready' || forecast.points.length === 0) {
      return null;
    }
    return buildChartGeometry(forecast.points);
  }, [forecast]);

  // Sell Now vs. Wait logic
  const sellRecommendation = useMemo(() => {
    if (forecast.status !== 'ready' || forecast.points.length < 2) {
      return null;
    }
    
    const current = forecast.points[0]?.price ?? 0;
    const at3m = forecast.points[1]?.price ?? current;
    const monthlyBleed3m = current - at3m;
    const monthlyBleedRate = monthlyBleed3m / 3;
    const monthlyBleedPct = current > 0 ? (monthlyBleedRate / current) * 100 : 0;

    let verdict, verdict_label, verdict_class;
    if (monthlyBleedPct >= 2.2 || monthlyBleedRate >= 2500) {
      verdict = 'SELL NOW // STEEP DECAY';
      verdict_label = 'SELL NOW';
      verdict_class = 'bg-[#FFE4E6] text-[#9F1239]';
    } else if (monthlyBleedPct >= 1.2) {
      verdict = 'SELL SOON // MODERATE DECAY';
      verdict_label = 'SELL SOON';
      verdict_class = 'bg-[#FEF3C7] text-[#92400E]';
    } else {
      verdict = 'HOLD // PLATEAUED';
      verdict_label = 'HOLD';
      verdict_class = 'bg-[#D1FAE5] text-[#065F46]';
    }

    return {
      verdict,
      verdict_label,
      verdict_class,
      monthlyBleed3m: Math.round(monthlyBleed3m),
      monthlyBleedRate: Math.round(monthlyBleedRate),
      monthlyBleedPct,
    };
  }, [forecast]);

  const badgeText =
    forecast.status === 'ready'
      ? `-${forecast.dropPct12m.toFixed(1)}% / 12M`
      : forecast.status === 'error'
        ? 'INVALID'
        : forecast.status === 'insufficient_data'
          ? 'LIMITED DATA'
          : 'PENDING';

  const badgeClass =
    forecast.status === 'ready'
      ? 'bg-[#0E1113] text-[#A2C3CA]'
      : forecast.status === 'error'
        ? 'bg-[#FFE4E6] text-[#9F1239]'
        : 'bg-[#FEF3C7] text-[#92400E]';

  const accessibleSummary =
    forecast.status === 'ready'
      ? `Projected resale value over 12 months: Current ${formatInr(forecast.currentPrice)}, 6 months ${formatInr(forecast.est6m)}, 12 months ${formatInr(forecast.est12m)}, a ${forecast.dropPct12m.toFixed(1)} percent drop.`
      : forecast.reason;

  return (
    <section
      aria-labelledby="depreciation-forecast-heading"
      className="relative border border-[#C2D0C6] bg-white p-3 sm:p-3.5"
    >
      <PixelCornerAccent color="#0E1113" />

      {/* Header */}
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="depreciation-forecast-heading"
            className="font-mono-num text-xs font-semibold tracking-wider text-[#0E1113] uppercase"
          >
            [ 03 // DEPRECIATION FORECAST ]
          </h2>
          <span className="border border-[#C2D0C6] bg-[#E9EFEA] px-1.5 py-0.5 font-mono-num text-[10px] font-medium tracking-wider text-[#0E1113]/70 uppercase">
            MODEL-BASED PROJECTION
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`px-2.5 py-0.5 font-mono-num text-xs font-semibold tabular-nums ${badgeClass}`}
          >
            {badgeText}
          </span>
          {sellRecommendation ? (
            <span
              className={`px-2.5 py-0.5 font-mono-num text-xs font-semibold uppercase ${sellRecommendation.verdict_class}`}
              title={sellRecommendation.verdict}
            >
              {sellRecommendation.verdict_label}
            </span>
          ) : null}
        </div>
      </div>

      {/* Empty / Error / Insufficient States */}
      {forecast.status !== 'ready' ? (
        <div
          role={forecast.status === 'error' ? 'alert' : 'status'}
          className={`mt-3 border p-4 font-mono-num text-xs ${forecast.status === 'error'
            ? 'border-[#9F1239]/30 bg-[#FFE4E6] text-[#9F1239]'
            : forecast.status === 'insufficient_data'
              ? 'border-[#92400E]/30 bg-[#FEF3C7] text-[#92400E]'
              : 'border-[#C2D0C6] bg-[#DCE5DE] text-[#0E1113]/80'
            }`}
        >
          {forecast.reason}
        </div>
      ) : null}

      {/* 3M Value Bleed Callout */}
      {forecast.status === 'ready' && sellRecommendation ? (
        <div className="mt-2 border border-[#C2D0C6] bg-[#DCE5DE] px-3 py-2">
          <div className="font-mono-num text-[11px] text-[#0E1113]/80">
            <span className="font-semibold">3-Month Bleed:</span>{' '}
            {formatInr(sellRecommendation.monthlyBleed3m)} loss (₹
            {sellRecommendation.monthlyBleedRate}/mo · {sellRecommendation.monthlyBleedPct.toFixed(1)}%/mo) —{' '}
            <span className="font-semibold">{sellRecommendation.verdict_label}</span>
          </div>
        </div>
      ) : null}

      {/* SVG Depreciation Line Chart */}
      {forecast.status === 'ready' && chart ? (
        <>
          <div className="mt-1.5 border border-[#C2D0C6] bg-white p-1 sm:p-1.5">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              role="img"
              aria-label={accessibleSummary}
              className="block h-auto w-full"
            >
              <title>12-Month Resale Depreciation Forecast</title>
              <desc>{accessibleSummary}</desc>

              {/* Horizontal Gridlines & Y-Axis Labels */}
              {chart.yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={PAD.left}
                    y1={tick.y}
                    x2={CHART_W - PAD.right}
                    y2={tick.y}
                    stroke="#DCE5DE"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD.left - 10}
                    y={tick.y + 4}
                    textAnchor="end"
                    fill="#0E1113"
                    fillOpacity="0.68"
                    fontFamily="'JetBrains Mono', monospace"
                    fontSize="11"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {/* Glacier Area Fill */}
              {chart.areaPoints ? (
                <polygon
                  points={chart.areaPoints}
                  fill="#A2C3CA"
                  fillOpacity="0.22"
                />
              ) : null}

              {/* Glacier Teal Forecast Line */}
              <polyline
                points={chart.linePoints}
                fill="none"
                stroke="#6E9FA9"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* Data Points & X-Axis Labels */}
              {chart.coords.map((pt) => (
                <g key={pt.label}>
                  <text
                    x={pt.x}
                    y={Math.max(12, pt.y - 9)}
                    textAnchor="middle"
                    fill="#0E1113"
                    fillOpacity="0.85"
                    fontFamily="'JetBrains Mono', monospace"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {formatInrCompact(pt.price)}
                  </text>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    fill="#0E1113"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  >
                    <title>
                      {pt.label}: {formatInr(pt.price)}
                    </title>
                  </circle>
                  <text
                    x={pt.x}
                    y={CHART_H - 4}
                    textAnchor="middle"
                    fill="#0E1113"
                    fillOpacity="0.72"
                    fontFamily="'JetBrains Mono', monospace"
                    fontSize="11"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          {/* Four Forecast Summary Metrics */}
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-2 text-[#0E1113]">
              <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
                CURRENT
              </div>
              <div className="mt-0.5 font-mono-num text-sm font-bold tabular-nums">
                {formatInr(forecast.currentPrice)}
              </div>
            </div>

            <div className="border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-2 text-[#0E1113]">
              <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
                6M EST.
              </div>
              <div className="mt-0.5 font-mono-num text-sm font-bold tabular-nums">
                {formatInr(forecast.est6m)}
              </div>
            </div>

            <div className="border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-2 text-[#0E1113]">
              <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
                12M EST.
              </div>
              <div className="mt-0.5 font-mono-num text-sm font-bold tabular-nums">
                {formatInr(forecast.est12m)}
              </div>
            </div>

            <div className="border border-[#0E1113] bg-[#0E1113] px-2.5 py-2 text-[#A2C3CA]">
              <div className="font-mono-num text-[10px] font-semibold tracking-wider text-white/75 uppercase">
                12M DROP
              </div>
              <div className="mt-0.5 font-mono-num text-sm font-bold tabular-nums">
                -{forecast.dropPct12m.toFixed(1)}%
              </div>
            </div>
          </div>

          {forecast.limitations.length > 0 ? (
            <div
              role="status"
              className="mt-1.5 border border-[#92400E]/30 bg-[#FEF3C7] px-2.5 py-1 font-mono-num text-[11px] text-[#92400E]"
            >
              {forecast.limitations.join(' ')}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
