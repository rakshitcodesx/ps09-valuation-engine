import { formatInr } from './localEstimator';
import { calculateDepreciationForecast, formatInrCompact } from './depreciationForecast';

export function generateValuationReport({
  listing,
  sales,
  valuationResult,
}) {
  const timestamp = new Date().toISOString();
  const dateStr = new Date(timestamp).toLocaleString('en-IN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

  const methodA = valuationResult?.method_a ?? {};
  const methodB = valuationResult?.method_b ?? {};
  const comparison = valuationResult?.comparison ?? {};
  const attribution = valuationResult?.attribution ?? {};
  const ensemblePrice = valuationResult?.ensemble_price ?? 0;
  const priceLow = valuationResult?.price_low ?? 0;
  const priceHigh = valuationResult?.price_high ?? 0;

  const forecast = calculateDepreciationForecast({ sales, listing, valuationResult });

  // Sell recommendation
  let sellRec = { label: '—', pct: '—', rate: '—' };
  if (forecast.status === 'ready' && forecast.points.length >= 2) {
    const current = forecast.points[0]?.price ?? 0;
    const at3m = forecast.points[1]?.price ?? current;
    const monthlyBleed = current - at3m;
    const monthlyRate = monthlyBleed / 3;
    const monthlyPct = current > 0 ? (monthlyRate / current) * 100 : 0;

    if (monthlyPct >= 2.2 || monthlyRate >= 2500) {
      sellRec = { label: 'SELL NOW // STEEP DECAY', pct: monthlyPct.toFixed(1), rate: Math.round(monthlyRate) };
    } else if (monthlyPct >= 1.2) {
      sellRec = { label: 'SELL SOON // MODERATE DECAY', pct: monthlyPct.toFixed(1), rate: Math.round(monthlyRate) };
    } else {
      sellRec = { label: 'HOLD // PLATEAUED', pct: monthlyPct.toFixed(1), rate: Math.round(monthlyRate) };
    }
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Valuation // Engine Certificate</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;
      background: #fff;
      color: #0E1113;
      line-height: 1.6;
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
      padding: 40px 20px;
    }
    .header {
      text-align: center;
      border-bottom: 2px solid #0E1113;
      padding-bottom: 20px;
      margin-bottom: 30px;
    }
    .header h1 {
      font-size: 24px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 2px;
      margin-bottom: 8px;
    }
    .header .timestamp {
      font-size: 12px;
      color: #0E1113/60;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .section {
      margin-bottom: 30px;
    }
    .section-title {
      font-size: 14px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      border-bottom: 1px solid #A2C3CA;
      padding-bottom: 8px;
      margin-bottom: 16px;
      color: #0E1113;
    }
    .specs-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 15px;
      margin-bottom: 20px;
    }
    .spec-item {
      background: #E9EFEA;
      padding: 12px;
      border: 1px solid #C2D0C6;
    }
    .spec-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #0E1113/60;
      margin-bottom: 4px;
    }
    .spec-value {
      font-size: 16px;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
      color: #0E1113;
    }
    .fair-value-box {
      background: #A2C3CA;
      color: #0E1113;
      padding: 20px;
      border: 2px solid #0E1113;
      margin-bottom: 20px;
    }
    .fair-value-primary {
      font-size: 32px;
      font-weight: 700;
      font-family: 'JetBrains Mono', monospace;
      margin-bottom: 10px;
    }
    .fair-value-secondary {
      font-size: 13px;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 15px;
    }
    .fair-value-item {
      background: rgba(14, 17, 19, 0.1);
      padding: 10px;
    }
    .fair-value-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      opacity: 0.75;
      margin-bottom: 4px;
    }
    .fair-value-val {
      font-size: 14px;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
    }
    .method-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 15px;
      margin-bottom: 20px;
    }
    .method-card {
      border: 1px solid #C2D0C6;
      padding: 15px;
    }
    .method-title {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 10px;
      color: #0E1113;
    }
    .method-price {
      font-size: 20px;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
      margin-bottom: 8px;
    }
    .method-mae {
      font-size: 11px;
      color: #0E1113/60;
    }
    .attribution-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
    }
    .attribution-table td {
      padding: 10px;
      border-bottom: 1px solid #C2D0C6;
      font-size: 13px;
    }
    .attribution-label {
      font-weight: 600;
      text-transform: uppercase;
      width: 40%;
      color: #0E1113/80;
    }
    .attribution-value {
      text-align: right;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 600;
    }
    .attribution-value.positive {
      color: #065F46;
    }
    .attribution-value.negative {
      color: #9F1239;
    }
    .forecast-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 20px;
    }
    .forecast-item {
      background: #DCE5DE;
      padding: 12px;
      border: 1px solid #C2D0C6;
      text-align: center;
    }
    .forecast-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #0E1113/60;
      margin-bottom: 6px;
    }
    .forecast-value {
      font-size: 16px;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
    }
    .recommendation-box {
      background: #FEF3C7;
      border: 1px solid #92400E;
      color: #92400E;
      padding: 15px;
      margin-bottom: 20px;
    }
    .recommendation-title {
      font-weight: 600;
      font-size: 12px;
      text-transform: uppercase;
      margin-bottom: 8px;
      letter-spacing: 0.5px;
    }
    .recommendation-content {
      font-size: 13px;
    }
    .comps-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin-bottom: 20px;
    }
    .comps-table th {
      background: #0E1113;
      color: #A2C3CA;
      padding: 10px;
      text-align: left;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-size: 10px;
    }
    .comps-table td {
      padding: 10px;
      border-bottom: 1px solid #C2D0C6;
      font-family: 'JetBrains Mono', monospace;
    }
    .comps-table tr:nth-child(even) {
      background: #E9EFEA;
    }
    .footer {
      border-top: 1px solid #C2D0C6;
      padding-top: 15px;
      margin-top: 30px;
      font-size: 11px;
      color: #0E1113/60;
      text-align: center;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    @media print {
      body { background: #fff; }
      .container { padding: 20px; }
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header">
      <h1>Valuation // Engine Certificate</h1>
      <div class="timestamp">Generated ${dateStr}</div>
    </div>

    <!-- Target Phone Specs -->
    <div class="section">
      <div class="section-title">[ TARGET PHONE ]</div>
      <div class="specs-grid">
        <div class="spec-item">
          <div class="spec-label">Model</div>
          <div class="spec-value">${listing?.label || '—'}</div>
        </div>
        <div class="spec-item">
          <div class="spec-label">Age (Months)</div>
          <div class="spec-value">${listing?.age_months ?? '—'}</div>
        </div>
        <div class="spec-item">
          <div class="spec-label">Storage</div>
          <div class="spec-value">${listing?.storage_gb ?? '—'}GB</div>
        </div>
        <div class="spec-item">
          <div class="spec-label">Condition</div>
          <div class="spec-value">${(listing?.condition_factor ?? 1.0).toFixed(2)}</div>
        </div>
        <div class="spec-item">
          <div class="spec-label">Battery</div>
          <div class="spec-value">${listing?.battery_pct ?? 90}%</div>
        </div>
      </div>
    </div>

    <!-- Fair Value Summary -->
    <div class="section">
      <div class="section-title">[ FAIR VALUE // ENSEMBLE ]</div>
      <div class="fair-value-box">
        <div class="fair-value-primary">${formatInr(ensemblePrice)}</div>
        <div class="fair-value-secondary">
          <div class="fair-value-item">
            <div class="fair-value-label">80% Range Low</div>
            <div class="fair-value-val">${formatInr(priceLow)}</div>
          </div>
          <div class="fair-value-item">
            <div class="fair-value-label">80% Range High</div>
            <div class="fair-value-val">${formatInr(priceHigh)}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- Method Comparison -->
    <div class="section">
      <div class="section-title">[ VALUATION METHODS ]</div>
      <div class="method-grid">
        <div class="method-card">
          <div class="method-title">Method A: Ridge Linear</div>
          <div class="method-price">${formatInr(methodA?.estimated_price || 0)}</div>
          <div class="method-mae">MAE: ${formatInr(methodA?.mae || 0)}</div>
        </div>
        <div class="method-card">
          <div class="method-title">Method B: Log-Depreciation + Comps</div>
          <div class="method-price">${formatInr(methodB?.estimated_price || 0)}</div>
          <div class="method-mae">MAE: ${formatInr(methodB?.mae || 0)}</div>
        </div>
      </div>
      <div style="font-size: 12px; padding: 10px; background: #E9EFEA; margin-bottom: 10px;">
        <strong>Agreement:</strong> ${comparison?.agreement_level || '—'} (${comparison?.abs_diff ? formatInr(comparison.abs_diff) : '—'}, ${comparison?.pct_diff?.toFixed(1) || '—'}%)
      </div>
    </div>

    <!-- Why This Price? Attribution -->
    <div class="section">
      <div class="section-title">[ WHY THIS PRICE? // ATTRIBUTION ]</div>
      <table class="attribution-table">
        <tr>
          <td class="attribution-label">Base Comp Anchor</td>
          <td class="attribution-value">${formatInr(attribution?.base_comp_inr || 0)}</td>
        </tr>
        <tr>
          <td class="attribution-label">Age Delta</td>
          <td class="attribution-value ${(attribution?.age_delta_inr || 0) >= 0 ? 'positive' : 'negative'}">
            ${(attribution?.age_delta_inr || 0) >= 0 ? '+' : ''}${formatInr(attribution?.age_delta_inr || 0)}
          </td>
        </tr>
        <tr>
          <td class="attribution-label">Storage Delta</td>
          <td class="attribution-value ${(attribution?.storage_delta_inr || 0) >= 0 ? 'positive' : 'negative'}">
            ${(attribution?.storage_delta_inr || 0) >= 0 ? '+' : ''}${formatInr(attribution?.storage_delta_inr || 0)}
          </td>
        </tr>
        <tr>
          <td class="attribution-label">Condition Delta</td>
          <td class="attribution-value ${(attribution?.condition_delta_inr || 0) >= 0 ? 'positive' : 'negative'}">
            ${(attribution?.condition_delta_inr || 0) >= 0 ? '+' : ''}${formatInr(attribution?.condition_delta_inr || 0)}
          </td>
        </tr>
        <tr>
          <td class="attribution-label">Battery Delta</td>
          <td class="attribution-value ${(attribution?.battery_delta_inr || 0) >= 0 ? 'positive' : 'negative'}">
            ${(attribution?.battery_delta_inr || 0) >= 0 ? '+' : ''}${formatInr(attribution?.battery_delta_inr || 0)}
          </td>
        </tr>
      </table>
    </div>

    <!-- 12-Month Depreciation & Recommendation -->
    <div class="section">
      <div class="section-title">[ 12-MONTH DEPRECIATION // SELL/HOLD ]</div>
      ${forecast.status === 'ready'
        ? `
        <div class="forecast-grid">
          ${forecast.points.map((p) => `
            <div class="forecast-item">
              <div class="forecast-label">${p.label}</div>
              <div class="forecast-value">${formatInrCompact(p.price)}</div>
            </div>
          `).join('')}
        </div>
        <div class="recommendation-box">
          <div class="recommendation-title">${sellRec.label}</div>
          <div class="recommendation-content">
            Monthly depreciation: ₹${sellRec.rate}/mo (${sellRec.pct}%/mo)
          </div>
        </div>
        `
        : `<div style="padding: 15px; background: #FEF3C7; border: 1px solid #C2D0C6; color: #92400E; font-size: 12px;">
            ${forecast.reason}
          </div>`
      }
    </div>

    <!-- Historical Comps -->
    <div class="section">
      <div class="section-title">[ HISTORICAL COMPS POOL ]</div>
      ${sales && sales.length > 0
        ? `
        <table class="comps-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Label</th>
              <th>Age (mo)</th>
              <th>Storage (GB)</th>
              <th>Sale Price</th>
              <th>Condition</th>
              <th>Battery</th>
            </tr>
          </thead>
          <tbody>
            ${sales.map((s) => `
              <tr>
                <td>${s.id || '—'}</td>
                <td>${s.label || '—'}</td>
                <td>${s.age_months ?? '—'}</td>
                <td>${s.storage_gb ?? '—'}</td>
                <td>${formatInr(s.sale_price ?? 0)}</td>
                <td>${(s.condition_factor ?? 1.0).toFixed(2)}</td>
                <td>${s.battery_pct ?? 90}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        `
        : '<div style="padding: 15px; background: #E9EFEA; border: 1px solid #C2D0C6; color: #0E1113/60; font-size: 12px;">No historical sales data available.</div>'
      }
    </div>

    <!-- Footer -->
    <div class="footer">
      Valuation // Engine — PS-09 Pricing Intelligence
    </div>
  </div>
</body>
</html>`;

  return html;
}
