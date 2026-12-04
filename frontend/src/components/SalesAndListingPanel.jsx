import { useMemo, useState } from 'react';
import { formatInr, validateInputs } from '../lib/localEstimator';
import { BRANDS, modelsForBrand, ageMonthsFromLaunch } from '../lib/phoneCatalog';
import { generateValuationReport } from '../lib/reportGenerator';
import { PixelCornerAccent } from './PixelBackdrop';
import { LiveSalesSync } from './LiveSalesSync';

const CONDITION_SEGMENTS = [
  { label: 'Mint', value: 1.0 },
  { label: 'Good', value: 0.88 },
  { label: 'Fair', value: 0.75 },
];

function toFormDraft(listing) {
  return {
    label: String(listing?.label ?? 'Target Listing'),
    age_months: listing?.age_months ?? 12,
    storage_gb: listing?.storage_gb ?? 256,
    condition_factor: listing?.condition_factor ?? 1.0,
    battery_pct: listing?.battery_pct ?? 90,
  };
}

function parseNumericInput(raw) {
  if (typeof raw === 'number') return raw;
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') return Number.NaN;
  return Number(trimmed);
}

function parseDraftToListing(draft) {
  return {
    label: String(draft.label || 'Target Listing').trim() || 'Target Listing',
    age_months: parseNumericInput(draft.age_months),
    storage_gb: parseNumericInput(draft.storage_gb),
    condition_factor: parseNumericInput(draft.condition_factor),
    battery_pct: parseNumericInput(draft.battery_pct),
  };
}

function validateNewSaleDraft(saleDraft) {
  const age = parseNumericInput(saleDraft.age_months);
  const storage = parseNumericInput(saleDraft.storage_gb);
  const price = parseNumericInput(saleDraft.sale_price);
  const cond =
    String(saleDraft.condition_factor ?? '').trim() === ''
      ? 1.0
      : parseNumericInput(saleDraft.condition_factor);
  const batt =
    String(saleDraft.battery_pct ?? '').trim() === ''
      ? 90.0
      : parseNumericInput(saleDraft.battery_pct);

  const errs = [];
  const label = String(saleDraft.label ?? '').trim();
  if (!label) errs.push('Model name is required.');
  if (!Number.isFinite(age) || age < 0) errs.push('Age must be >= 0 months.');
  if (!Number.isFinite(storage) || storage <= 0) errs.push('Storage must be > 0 GB.');
  if (!Number.isFinite(price) || price <= 0) errs.push('Price must be > ₹0.');
  if (!Number.isFinite(cond) || cond <= 0 || cond > 2.0) {
    errs.push('Condition must be in (0, 2.0].');
  }
  if (!Number.isFinite(batt) || batt < 0 || batt > 100) {
    errs.push('Battery % must be 0–100.');
  }

  return {
    errs,
    record: {
      id: `SALE-${String(Date.now()).slice(-4)}`,
      label,
      age_months: age,
      storage_gb: storage,
      sale_price: price,
      condition_factor: cond,
      battery_pct: batt,
    },
  };
}

function parseImportedSales(rawText, existingCount) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    return { records: [], errors: ['Paste CSV rows or a JSON array before importing.'] };
  }

  const parsedRecords = [];
  const errors = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      list.forEach((item, idx) => {
        if (!item || typeof item !== 'object') {
          errors.push(`JSON item #${idx + 1}: must be an object.`);
          return;
        }
        const check = validateNewSaleDraft({
          label: item.label ?? `Imported #${idx + 1}`,
          age_months: item.age_months,
          storage_gb: item.storage_gb,
          sale_price: item.sale_price,
          condition_factor: item.condition_factor ?? 1.0,
          battery_pct: item.battery_pct ?? 90.0,
        });
        if (check.errs.length > 0) {
          errors.push(`JSON item #${idx + 1}: ${check.errs.join(' ')}`);
        } else {
          parsedRecords.push({
            ...check.record,
            id: String(
              item.id || `IMP-${String(existingCount + parsedRecords.length + 1).padStart(3, '0')}`
            ),
          });
        }
      });
      return { records: parsedRecords, errors };
    } catch (err) {
      return { records: [], errors: [`Invalid JSON syntax: ${err.message}`] };
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  lines.forEach((line, idx) => {
    const cols = line.split(',').map((c) => c.trim());
    if (
      idx === 0 &&
      cols.length >= 4 &&
      Number.isNaN(Number(cols[1])) &&
      /age/i.test(cols[1])
    ) {
      return;
    }

    if (cols.length < 4 || cols.length > 6) {
      errors.push(
        `Line ${idx + 1}: expected 4–6 columns (label,age_months,storage_gb,sale_price[,condition_factor,battery_pct]).`
      );
      return;
    }

    const check = validateNewSaleDraft({
      label: cols[0],
      age_months: cols[1],
      storage_gb: cols[2],
      sale_price: cols[3],
      condition_factor: cols[4] ?? 1.0,
      battery_pct: cols[5] ?? 90.0,
    });

    if (check.errs.length > 0) {
      errors.push(`Line ${idx + 1}: ${check.errs.join(' ')}`);
    } else {
      parsedRecords.push({
        ...check.record,
        id: `IMP-${String(existingCount + parsedRecords.length + 1).padStart(3, '0')}`,
      });
    }
  });

  if (parsedRecords.length === 0 && errors.length === 0) {
    errors.push('No data rows found after CSV header.');
  }

  return { records: parsedRecords, errors };
}

function isSaleRowInvalid(row) {
  const cond = row?.condition_factor ?? 1.0;
  const batt = row?.battery_pct ?? 90.0;
  return (
    !Number.isFinite(row?.sale_price) ||
    row.sale_price <= 0 ||
    !Number.isFinite(row?.age_months) ||
    row.age_months < 0 ||
    !Number.isFinite(row?.storage_gb) ||
    row.storage_gb <= 0 ||
    !Number.isFinite(cond) ||
    cond <= 0 ||
    cond > 2.0 ||
    !Number.isFinite(batt) ||
    batt < 0 ||
    batt > 100
  );
}

// ---------------------------------------------------------------------------
// DealChecker — "Check a Listing Deal" input bar
// ---------------------------------------------------------------------------

function DealChecker({ valuationResult, askingPrice, onAskingPriceChange }) {
  const ensemblePrice = valuationResult?.ensemble_price ?? null;
  const isValid = Boolean(valuationResult?.valid) && ensemblePrice !== null && ensemblePrice > 0;

  const rawAsking = parseFloat(String(askingPrice ?? '').replace(/[^0-9.]/g, ''));
  const hasAsking = Number.isFinite(rawAsking) && rawAsking > 0;

  let verdict = null;
  if (isValid && hasAsking) {
    const diffRs = rawAsking - ensemblePrice;
    const diffPct = (diffRs / ensemblePrice) * 100;
    if (diffPct < -8) {
      verdict = {
        label: 'GREAT DEAL',
        bgCls: 'bg-[#D1FAE5] text-[#065F46] border-[#065F46]/30',
        sign: '-',
        diffRs: Math.abs(diffRs),
        diffPct: Math.abs(diffPct),
      };
    } else if (diffPct > 8) {
      verdict = {
        label: 'OVERPRICED',
        bgCls: 'bg-[#FFE4E6] text-[#9F1239] border-[#9F1239]/30',
        sign: '+',
        diffRs: Math.abs(diffRs),
        diffPct: Math.abs(diffPct),
      };
    } else {
      verdict = {
        label: 'FAIR MARKET',
        bgCls: 'bg-[#FEF3C7] text-[#92400E] border-[#92400E]/30',
        sign: diffRs >= 0 ? '+' : '-',
        diffRs: Math.abs(diffRs),
        diffPct: Math.abs(diffPct),
      };
    }
  }

  return (
    <div className="mt-3 border-t border-[#C2D0C6] pt-3">
      <div className="mb-1.5 font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
        CHECK A LISTING DEAL
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono-num text-sm text-[#0E1113]/50">
            ₹
          </span>
          <input
            type="number"
            step="100"
            min="0"
            aria-label="Asking price to check"
            placeholder="Enter asking price"
            value={askingPrice}
            onChange={(e) => onAskingPriceChange(e.target.value)}
            className="w-full border border-[#C2D0C6] bg-[#DCE5DE] py-1.5 pl-7 pr-3 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
          />
        </div>
      </div>

      {verdict ? (
        <div className={`mt-2 flex items-center justify-between gap-3 border p-2.5 ${verdict.bgCls}`}>
          <span className="font-mono-num text-xs font-bold tracking-wider uppercase">
            {verdict.label}
          </span>
          <span className="font-mono-num text-xs tabular-nums">
            {verdict.sign}₹{Math.round(verdict.diffRs).toLocaleString('en-IN')}
            {' '}
            ({verdict.sign}{verdict.diffPct.toFixed(1)}%)
          </span>
        </div>
      ) : isValid ? (
        <div className="mt-2 font-mono-num text-[10px] text-[#0E1113]/40">
          Fair value: {formatInr(ensemblePrice)} — enter an asking price above
        </div>
      ) : (
        <div className="mt-2 font-mono-num text-[10px] text-[#0E1113]/40">
          Run ESTIMATE PRICE first to enable deal checking
        </div>
      )}
    </div>
  );
}

export function SalesAndListingPanel({
  listing,
  sales = [],
  validationErrors = [],
  onEstimateListing,
  onAddSale,
  onRemoveSale,
  onImportSales,
  mode = 'demo',
  liveSalesProps = null,
  onModelSelect = null,
  valuationResult = null,
}) {
  // Brand/model cascade state — initialise from listing.label if recognisable
  const [selectedBrand, setSelectedBrand] = useState(() => BRANDS[0]);
  const [selectedModel, setSelectedModel] = useState(
    () => modelsForBrand(BRANDS[0])[0]?.name ?? ''
  );

  const handleBrandChange = (nextBrand) => {
    const models = modelsForBrand(nextBrand);
    const firstModel = models[0] ?? null;
    setSelectedBrand(nextBrand);
    setSelectedModel(firstModel?.name ?? '');
    if (firstModel) {
      const age = ageMonthsFromLaunch(firstModel.launchYear, firstModel.launchMonth);
      setListingDraft((prev) => ({
        ...prev,
        label: firstModel.name,
        age_months: age,
      }));
      if (onModelSelect) {
        onModelSelect({ brand: nextBrand, model: firstModel.name, age_months: age });
      }
    }
  };

  const handleModelChange = (nextModelName) => {
    setSelectedModel(nextModelName);
    const models = modelsForBrand(selectedBrand);
    const found = models.find((m) => m.name === nextModelName);
    if (found) {
      const age = ageMonthsFromLaunch(found.launchYear, found.launchMonth);
      setListingDraft((prev) => ({
        ...prev,
        label: found.name,
        age_months: age,
      }));
      if (onModelSelect) {
        onModelSelect({ brand: selectedBrand, model: nextModelName, age_months: age });
      }
    }
  };

  const currentBrandModels = useMemo(
    () => modelsForBrand(selectedBrand),
    [selectedBrand]
  );

  const [listingDraft, setListingDraft] = useState(() => toFormDraft(listing));
  const [prevListingRef, setPrevListingRef] = useState(listing);

  if (listing !== prevListingRef) {
    setPrevListingRef(listing);
    setListingDraft(toFormDraft(listing));
    for (const brandName of BRANDS) {
      const match = modelsForBrand(brandName).find((m) => m.name === listing?.label);
      if (match) {
        if (brandName !== selectedBrand) setSelectedBrand(brandName);
        if (match.name !== selectedModel) setSelectedModel(match.name);
        break;
      }
    }
  }

  const [showAddSale, setShowAddSale] = useState(false);
  const [saleDraft, setSaleDraft] = useState({
    label: '',
    age_months: '14',
    storage_gb: '256',
    sale_price: '45000',
    condition_factor: '0.88',
    battery_pct: '89',
  });
  const [addSaleErrors, setAddSaleErrors] = useState([]);

  const [showCsvPanel, setShowCsvPanel] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErrors, setImportErrors] = useState([]);
  const [importNotice, setImportNotice] = useState('');

  const [askingPrice, setAskingPrice] = useState('');

  const parsedListing = useMemo(
    () => parseDraftToListing(listingDraft),
    [listingDraft]
  );

  const liveValidation = useMemo(
    () => validateInputs(sales, parsedListing),
    [sales, parsedListing]
  );

  const fieldErrors = liveValidation.fieldErrors ?? {};
  const combinedErrors =
    liveValidation.errors.length > 0 ? liveValidation.errors : validationErrors;

  const handleListingField = (field, value) => {
    setListingDraft((prev) => ({ ...prev, [field]: value }));
  };

  const handleListingSubmit = (event) => {
    event.preventDefault();
    onEstimateListing(parsedListing);
  };

  const handleAddSaleSubmit = (event) => {
    event.preventDefault();
    const { errs, record } = validateNewSaleDraft(saleDraft);
    if (errs.length > 0) {
      setAddSaleErrors(errs);
      return;
    }
    setAddSaleErrors([]);
    onAddSale(record);
    setSaleDraft({
      label: '',
      age_months: '14',
      storage_gb: '256',
      sale_price: '45000',
      condition_factor: '0.88',
      battery_pct: '89',
    });
    setShowAddSale(false);
  };

  const handleExportReport = () => {
    const html = generateValuationReport({
      listing: parsedListing,
      sales,
      valuationResult,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `valuation-report-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = (importMode) => {
    const { records, errors } = parseImportedSales(importText, sales.length);
    if (errors.length > 0) {
      setImportErrors(errors);
      setImportNotice('');
      return;
    }
    setImportErrors([]);
    onImportSales(records, importMode);
    setImportNotice(
      `${importMode === 'replace' ? 'Replaced with' : 'Appended'} ${records.length} row${records.length === 1 ? '' : 's'}.`
    );
    setImportText('');
  };

  const handleExportCurrentCsv = () => {
    const header = 'label,age_months,storage_gb,sale_price,condition_factor,battery_pct';
    const rows = sales.map(
      (s) =>
        `${s.label},${s.age_months},${s.storage_gb},${s.sale_price},${s.condition_factor ?? 1.0},${s.battery_pct ?? 90}`
    );
    setImportText([header, ...rows].join('\n'));
    setImportErrors([]);
    setImportNotice('Loaded current past sales as CSV.');
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      {/* Card 1: [ 01 // TARGET PHONE ] */}
      <section
        aria-labelledby="target-phone-heading"
        className="relative border border-[#C2D0C6] bg-white p-4 sm:p-5 lg:col-span-6"
      >
        <PixelCornerAccent color="#0E1113" />

        <div className="mt-0.5 font-mono-num text-xs font-semibold tracking-wider text-[#0E1113]/70">
          [ 01 // TARGET PHONE ]
        </div>
        <h2
          id="target-phone-heading"
          className="mt-0.5 font-display text-lg font-bold text-[#0E1113]"
        >
          Describe the phone to value
        </h2>

        <form className="mt-3 space-y-3" onSubmit={handleListingSubmit} noValidate>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="listing-age"
                className="mb-1 block font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase"
              >
                AGE (MONTHS)
              </label>
              <input
                id="listing-age"
                type="number"
                step="any"
                value={listingDraft.age_months}
                onChange={(e) => handleListingField('age_months', e.target.value)}
                className={`w-full border bg-[#DCE5DE] px-3 py-1.5 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none ${
                  fieldErrors.age_months ? 'border-[#9F1239]' : 'border-[#C2D0C6]'
                }`}
              />
              {fieldErrors.age_months ? (
                <p className="mt-1 font-mono-num text-xs text-[#9F1239]">
                  {fieldErrors.age_months}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="listing-storage"
                className="mb-1 block font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase"
              >
                STORAGE (GB)
              </label>
              <input
                id="listing-storage"
                type="number"
                step="any"
                value={listingDraft.storage_gb}
                onChange={(e) => handleListingField('storage_gb', e.target.value)}
                className={`w-full border bg-[#DCE5DE] px-3 py-1.5 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none ${
                  fieldErrors.storage_gb ? 'border-[#9F1239]' : 'border-[#C2D0C6]'
                }`}
              />
              {fieldErrors.storage_gb ? (
                <p className="mt-1 font-mono-num text-xs text-[#9F1239]">
                  {fieldErrors.storage_gb}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="listing-brand"
                className="mb-1 block font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase"
              >
                BRAND
              </label>
              <select
                id="listing-brand"
                value={selectedBrand}
                onChange={(e) => handleBrandChange(e.target.value)}
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-3 py-1.5 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              >
                {BRANDS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="listing-battery"
                className="mb-1 block font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase"
              >
                BATTERY %
              </label>
              <input
                id="listing-battery"
                type="number"
                step="1"
                value={listingDraft.battery_pct}
                onChange={(e) => handleListingField('battery_pct', e.target.value)}
                className={`w-full border bg-[#DCE5DE] px-3 py-1.5 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none ${
                  fieldErrors.battery_pct ? 'border-[#9F1239]' : 'border-[#C2D0C6]'
                }`}
              />
              {fieldErrors.battery_pct ? (
                <p className="mt-1 font-mono-num text-xs text-[#9F1239]">
                  {fieldErrors.battery_pct}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="listing-model"
              className="mb-1 block font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase"
            >
              MODEL
            </label>
            <select
              id="listing-model"
              value={selectedModel}
              onChange={(e) => handleModelChange(e.target.value)}
              className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-3 py-1.5 font-mono-num text-sm text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
            >
              {currentBrandModels.map((m) => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/80 uppercase">
                CONDITION
              </span>
              <span className="font-mono-num text-[11px] text-[#0E1113]/60">
                factor {Number.isFinite(parsedListing.condition_factor) ? parsedListing.condition_factor.toFixed(2) : '—'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Phone condition">
              {CONDITION_SEGMENTS.map((seg) => {
                const isSelected =
                  Math.abs(Number(listingDraft.condition_factor) - seg.value) < 0.015;
                return (
                  <button
                    key={seg.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleListingField('condition_factor', seg.value)}
                    className={`border px-3 py-1.5 font-mono-num text-xs font-semibold uppercase transition-colors ${
                      isSelected
                        ? 'border-[#0E1113] bg-[#0E1113] text-white'
                        : 'border-[#C2D0C6] bg-[#DCE5DE] text-[#0E1113] hover:bg-[#A2C3CA]'
                    }`}
                  >
                    {seg.label}
                  </button>
                );
              })}
            </div>
            {fieldErrors.condition_factor ? (
              <p className="mt-1 font-mono-num text-xs text-[#9F1239]">
                {fieldErrors.condition_factor}
              </p>
            ) : null}
          </div>

          {combinedErrors.length > 0 ? (
            <div
              role="alert"
              className="border border-[#9F1239]/30 bg-[#FFE4E6] p-2.5 font-mono-num text-xs text-[#9F1239]"
            >
              <div className="font-semibold uppercase">
                Validation Errors ({combinedErrors.length})
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {combinedErrors.map((err, i) => (
                  <li key={`${err}-${i}`}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <button
            type="submit"
            className="w-full bg-[#0E1113] px-4 py-2.5 font-display text-sm font-semibold tracking-wide text-white uppercase transition-colors hover:bg-[#1E2529]"
          >
            ESTIMATE PRICE
          </button>
        </form>

        {/* Check a Listing Deal */}
        <DealChecker
          valuationResult={valuationResult}
          askingPrice={askingPrice}
          onAskingPriceChange={setAskingPrice}
        />
      </section>

      {/* Card 2: [ 02 ] Past Sales */}
      <section
        aria-labelledby="past-sales-heading"
        className="relative border border-[#C2D0C6] bg-white p-4 sm:p-5 lg:col-span-6"
      >
        <PixelCornerAccent color="#A2C3CA" />

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="past-sales-heading"
            className="font-display text-lg font-bold text-[#0E1113]"
          >
            <span className="font-mono-num text-sm font-semibold text-[#0E1113]/70">
              [ 02 ]
            </span>{' '}
            Past Sales
          </h2>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowCsvPanel((v) => !v);
                setShowAddSale(false);
              }}
              className={`border px-2.5 py-1 font-mono-num text-xs font-semibold uppercase transition-colors ${
                showCsvPanel
                  ? 'border-[#0E1113] bg-[#0E1113] text-white'
                  : 'border-[#C2D0C6] bg-[#DCE5DE] text-[#0E1113] hover:bg-[#A2C3CA]'
              }`}
            >
              CSV / JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddSale((v) => !v);
                setShowCsvPanel(false);
              }}
              className={`border px-2.5 py-1 font-mono-num text-xs font-semibold uppercase transition-colors ${
                showAddSale
                  ? 'border-[#0E1113] bg-[#0E1113] text-white'
                  : 'border-[#C2D0C6] bg-[#A2C3CA] text-[#0E1113] hover:bg-[#0E1113] hover:text-white'
              }`}
            >
              {showAddSale ? 'CLOSE' : 'ADD SALE'}
            </button>

            {/* EXPORT REPORT button */}
            <button
              type="button"
              onClick={handleExportReport}
              disabled={!valuationResult?.valid}
              className="border border-[#C2D0C6] bg-[#E9EFEA] px-2.5 py-1 font-mono-num text-xs font-semibold uppercase text-[#0E1113] transition-colors hover:bg-[#A2C3CA] disabled:opacity-50 disabled:cursor-not-allowed"
              title={!valuationResult?.valid ? 'Run ESTIMATE PRICE first' : 'Export valuation certificate as HTML'}
            >
              EXPORT REPORT
            </button>
          </div>
        </div>

        {showAddSale ? (
          <form
            onSubmit={handleAddSaleSubmit}
            noValidate
            className="mt-4 space-y-3 border border-[#C2D0C6] bg-[#E9EFEA] p-4"
          >
            <div className="font-mono-num text-xs font-semibold uppercase text-[#0E1113]">
              Append Historical Sale
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                aria-label="New sale model"
                placeholder="Model (e.g. iPhone 15 128GB)"
                value={saleDraft.label}
                onChange={(e) =>
                  setSaleDraft((prev) => ({ ...prev, label: e.target.value }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                aria-label="New sale price in INR"
                placeholder="Price (₹)"
                value={saleDraft.sale_price}
                onChange={(e) =>
                  setSaleDraft((prev) => ({ ...prev, sale_price: e.target.value }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input
                type="number"
                step="any"
                aria-label="New sale age months"
                placeholder="Age (m)"
                value={saleDraft.age_months}
                onChange={(e) =>
                  setSaleDraft((prev) => ({ ...prev, age_months: e.target.value }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                aria-label="New sale storage GB"
                placeholder="GB"
                value={saleDraft.storage_gb}
                onChange={(e) =>
                  setSaleDraft((prev) => ({ ...prev, storage_gb: e.target.value }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
              <input
                type="number"
                step="0.01"
                aria-label="New sale condition factor"
                placeholder="Cond"
                value={saleDraft.condition_factor}
                onChange={(e) =>
                  setSaleDraft((prev) => ({
                    ...prev,
                    condition_factor: e.target.value,
                  }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
              <input
                type="number"
                step="1"
                aria-label="New sale battery percentage"
                placeholder="Batt %"
                value={saleDraft.battery_pct}
                onChange={(e) =>
                  setSaleDraft((prev) => ({ ...prev, battery_pct: e.target.value }))
                }
                className="w-full border border-[#C2D0C6] bg-[#DCE5DE] px-2.5 py-1.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
              />
            </div>

            {addSaleErrors.length > 0 ? (
              <div className="border border-[#9F1239]/30 bg-[#FFE4E6] p-2 font-mono-num text-xs text-[#9F1239]">
                {addSaleErrors.join(' ')}
              </div>
            ) : null}

            <button
              type="submit"
              className="bg-[#0E1113] px-3 py-1.5 font-display text-xs font-semibold text-white uppercase hover:bg-[#1E2529]"
            >
              APPEND ROW
            </button>
          </form>
        ) : null}

        {showCsvPanel ? (
          <div className="mt-4 space-y-3 border border-[#C2D0C6] bg-[#E9EFEA] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-num text-[11px] font-semibold uppercase text-[#0E1113]">
                Paste CSV or JSON (`label,age,gb,price`)
              </span>
              <button
                type="button"
                onClick={handleExportCurrentCsv}
                className="font-mono-num text-[11px] font-semibold text-[#0E1113] underline"
              >
                Load Current CSV
              </button>
            </div>
            <textarea
              rows={3}
              aria-label="CSV or JSON past sales input"
              placeholder={'iPhone 15 128GB,9,128,51000\niPhone 14 256GB,18,256,39500'}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full border border-[#C2D0C6] bg-[#DCE5DE] p-2.5 font-mono-num text-xs text-[#0E1113] focus:border-[#0E1113] focus:outline-none"
            />
            {importErrors.length > 0 ? (
              <div className="border border-[#9F1239]/30 bg-[#FFE4E6] p-2 font-mono-num text-xs text-[#9F1239]">
                {importErrors.join(' ')}
              </div>
            ) : null}
            {importNotice ? (
              <div className="border border-[#065F46]/30 bg-[#D1FAE5] p-2 font-mono-num text-xs text-[#065F46]">
                {importNotice}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleImportSubmit('append')}
                className="bg-[#0E1113] px-3 py-1.5 font-mono-num text-xs font-semibold text-white uppercase hover:bg-[#1E2529]"
              >
                APPEND
              </button>
              <button
                type="button"
                onClick={() => handleImportSubmit('replace')}
                className="border border-[#0E1113] bg-white px-3 py-1.5 font-mono-num text-xs font-semibold text-[#0E1113] uppercase hover:bg-[#A2C3CA]"
              >
                REPLACE ALL
              </button>
            </div>
          </div>
        ) : null}

        <div
          className={`mt-3 border border-[#C2D0C6] overflow-x-auto ${
            sales.length > 7 ? 'max-h-[240px] overflow-y-auto' : ''
          }`}
        >
          {sales.length === 0 ? (
            <div className="p-3 text-center font-mono-num text-xs text-[#0E1113]/70">
              No past sales loaded. Add a sale or import CSV/JSON.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[#A2C3CA]">
                <tr className="h-[30px] bg-[#A2C3CA] font-mono-num text-xs font-semibold text-[#0E1113] uppercase">
                  <th className="bg-[#A2C3CA] px-3 py-1.5 shadow-[inset_0_-1px_0_#C2D0C6]">
                    MODEL
                  </th>
                  <th className="bg-[#A2C3CA] px-2 py-1.5 text-right shadow-[inset_0_-1px_0_#C2D0C6]">
                    AGE
                  </th>
                  <th className="bg-[#A2C3CA] px-2 py-1.5 text-right shadow-[inset_0_-1px_0_#C2D0C6]">
                    GB
                  </th>
                  <th className="bg-[#A2C3CA] px-3 py-1.5 text-right shadow-[inset_0_-1px_0_#C2D0C6]">
                    PRICE (₹)
                  </th>
                  <th
                    className="w-8 bg-[#A2C3CA] px-2 py-1.5 text-center shadow-[inset_0_-1px_0_#C2D0C6]"
                    aria-label="Delete"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C2D0C6] bg-white text-xs">
                {sales.map((row) => {
                  const invalid = isSaleRowInvalid(row);
                  return (
                    <tr
                      key={row.id}
                      className={`h-[30px] ${
                        invalid ? 'bg-[#FFE4E6] text-[#9F1239]' : 'hover:bg-[#E9EFEA]'
                      }`}
                    >
                      <td className="max-w-[220px] truncate px-3 py-1 font-medium">
                        {row.label}
                      </td>
                      <td className="px-2 py-1 text-right font-mono-num tabular-nums">
                        {Math.round(row.age_months)}m
                      </td>
                      <td className="px-2 py-1 text-right font-mono-num tabular-nums">
                        {row.storage_gb}
                      </td>
                      <td className="px-3 py-1 text-right font-mono-num font-semibold tabular-nums">
                        {Number.isFinite(row.sale_price)
                          ? formatInr(row.sale_price)
                          : '—'}
                      </td>
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          aria-label={`Delete ${row.label}`}
                          title={`Delete ${row.label}`}
                          onClick={() => onRemoveSale(row.id)}
                          className="font-mono-num text-xs text-[#0E1113]/60 hover:text-[#9F1239]"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {mode === 'live' && liveSalesProps ? (
          <LiveSalesSync
            syncing={liveSalesProps.syncing}
            syncError={liveSalesProps.syncError}
            scrapedAt={liveSalesProps.scrapedAt}
            recordCount={liveSalesProps.recordCount}
            onSync={liveSalesProps.onSync}
          />
        ) : null}
      </section>
    </div>
  );
}
