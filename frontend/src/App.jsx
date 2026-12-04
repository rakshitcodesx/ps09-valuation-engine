import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PixelBackdrop } from './components/PixelBackdrop';
import { Header } from './components/Header';
import { TelemetryStrip } from './components/TelemetryStrip';
import { SalesAndListingPanel } from './components/SalesAndListingPanel';
import { FormulaComparisonView } from './components/FormulaComparisonView';
import { DepreciationForecast } from './components/DepreciationForecast';
import { BackendEmptyState } from './components/BackendEmptyState';
import { postEstimate } from './lib/api';
import { useMarketData } from './hooks/useMarketData';
import { evaluateValuation } from './lib/localEstimator';
import { BRANDS, modelsForBrand, ageMonthsFromLaunch } from './lib/phoneCatalog';

const DEFAULT_BRAND = BRANDS[0];
const DEFAULT_MODEL = modelsForBrand(DEFAULT_BRAND)[0];

const INITIAL_FILTER = {
  brand: DEFAULT_BRAND,
  model: DEFAULT_MODEL?.name ?? '',
};

const INITIAL_LISTING = {
  label: DEFAULT_MODEL?.name ?? 'iPhone 18 Pro Max',
  age_months: DEFAULT_MODEL
    ? ageMonthsFromLaunch(DEFAULT_MODEL.launchYear, DEFAULT_MODEL.launchMonth)
    : 3,
  storage_gb: 256,
  condition_factor: 0.88,
  battery_pct: 90,
};

function hasNonFiniteInputs(salesList, targetListing) {
  if (!targetListing) return true;
  if (
    [
      targetListing.age_months,
      targetListing.storage_gb,
      targetListing.condition_factor ?? 1.0,
      targetListing.battery_pct ?? 90.0,
    ].some((v) => typeof v !== 'number' || !Number.isFinite(v))
  ) {
    return true;
  }
  return (salesList ?? []).some((row) =>
    [
      row?.age_months,
      row?.storage_gb,
      row?.sale_price,
      row?.condition_factor ?? 1.0,
      row?.battery_pct ?? 90.0,
    ].some((v) => typeof v !== 'number' || !Number.isFinite(v))
  );
}

function App() {
  const market = useMarketData();

  const [sales, setSales] = useState([]);
  const [listing, setListing] = useState(() => INITIAL_LISTING);
  const [valuationResult, setValuationResult] = useState(null);
  const [estimateError, setEstimateError] = useState(null);
  const [isComparisonOpen, setIsComparisonOpen] = useState(false);

  const requestSeqRef = useRef(0);
  const salesRef = useRef(sales);
  const listingRef = useRef(listing);
  const activeFilterRef = useRef(INITIAL_FILTER);

  useEffect(() => {
    salesRef.current = sales;
    listingRef.current = listing;
  }, [sales, listing]);

  // Stable ref so the init effect below can call runEstimate without
  // capturing it at definition time (avoids lint warning).
  const runEstimateRef = useRef(null);

  // Run estimation via the FastAPI backend, falling back to the local
  // evaluator when the backend is unreachable.
  async function runEstimate(nextSales, nextListing) {
    if (hasNonFiniteInputs(nextSales, nextListing)) {
      const local = evaluateValuation(nextSales, nextListing);
      setValuationResult(local);
      setEstimateError(null);
      return local;
    }

    const seq = ++requestSeqRef.current;
    const localResult = evaluateValuation(nextSales, nextListing);
    setValuationResult(localResult);
    setEstimateError(null);

    try {
      const liveResult = await postEstimate(nextSales, nextListing);
      if (requestSeqRef.current !== seq) return liveResult;
      setValuationResult(liveResult);
      setEstimateError(null);
      return liveResult;
    } catch (err) {
      if (requestSeqRef.current === seq) {
        setEstimateError(
          err?.message ?? 'Backend unreachable — showing local estimate.'
        );
      }
      return localResult;
    }
  }

  // Keep the ref in sync with the latest closure each render (layout effect
  // runs synchronously after DOM mutations, before paint — safe from the
  // "read during render" lint rule).
  useLayoutEffect(() => {
    runEstimateRef.current = runEstimate;
  });

  // On mount: load cached scraped sales for default brand/model then run estimate.
  useEffect(() => {
    let cancelled = false;

    async function init() {
      const freshSales = await market.loadSales(activeFilterRef.current);
      if (cancelled) return;
      if (freshSales && freshSales.length > 0) {
        setSales(freshSales);
        runEstimateRef.current(freshSales, INITIAL_LISTING);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  // market.loadSales is stable (useCallback with no deps); safe to omit here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = useCallback(async (filter = null) => {
    const targetFilter =
      filter && typeof filter === 'object' && ('brand' in filter || 'model' in filter)
        ? filter
        : activeFilterRef.current;
    const freshSales = await market.refreshSales(targetFilter);
    if (freshSales && freshSales.length > 0) {
      setSales(freshSales);
      runEstimateRef.current(freshSales, listingRef.current);
    }
  }, [market]);

  const handleModelSelect = useCallback(async ({ brand, model, age_months }) => {
    activeFilterRef.current = { brand, model };
    const nextListing = {
      ...listingRef.current,
      label: model,
      ...(typeof age_months === 'number' && Number.isFinite(age_months)
        ? { age_months }
        : {}),
    };
    setListing(nextListing);
    const filteredSales = await market.loadSales({ brand, model });
    if (filteredSales) {
      setSales(filteredSales);
      runEstimateRef.current(filteredSales, nextListing);
    }
  }, [market]);

  const handleReset = useCallback(async () => {
    requestSeqRef.current += 1;
    activeFilterRef.current = INITIAL_FILTER;
    const freshSales = await market.loadSales(INITIAL_FILTER);
    if (freshSales && freshSales.length > 0) {
      setSales(freshSales);
      setListing(INITIAL_LISTING);
      runEstimateRef.current(freshSales, INITIAL_LISTING);
    }
  }, [market]);

  const handleEstimateListing = useCallback((nextListing) => {
    setListing(nextListing);
    runEstimateRef.current(salesRef.current, nextListing);
  }, []);

  const handleAddSale = useCallback((newRecord) => {
    const nextSales = [...salesRef.current, newRecord];
    setSales(nextSales);
    runEstimateRef.current(nextSales, listingRef.current);
  }, []);

  const handleRemoveSale = useCallback((saleId) => {
    const nextSales = salesRef.current.filter((row) => row.id !== saleId);
    setSales(nextSales);
    runEstimateRef.current(nextSales, listingRef.current);
  }, []);

  const handleImportSales = useCallback((importedRecords, importMode) => {
    const nextSales =
      importMode === 'replace'
        ? importedRecords
        : [...salesRef.current, ...importedRecords];
    setSales(nextSales);
    runEstimateRef.current(nextSales, listingRef.current);
  }, []);

  const showEmptyState =
    (market.status === 'error' ||
      market.status === 'idle' ||
      market.status === 'loading') &&
    sales.length === 0;

  const liveSalesProps = {
    syncing: market.isSyncing,
    syncError: market.syncError,
    scrapedAt: market.scrapedAt,
    recordCount: market.recordCount,
    onSync: () => handleRefresh(),
  };

  return (
    <>
      <PixelBackdrop />
      <div className="relative z-10 min-h-screen">
        <Header
          mode="live"
          isFallback={Boolean(estimateError)}
          onModeChange={() => {}}
          onOpenComparison={() => setIsComparisonOpen(true)}
          onReset={handleReset}
        />

        <main className="mx-auto flex w-[calc(100%-24px)] flex-col gap-4 py-4 pb-12 sm:w-[calc(100%-40px)] lg:w-[calc(100%-60px)]">
          {showEmptyState ? (
            <BackendEmptyState
              status={market.status}
              error={market.error}
              isSyncing={market.isSyncing}
              syncError={market.syncError}
              onSync={() => handleRefresh()}
            />
          ) : (
            <>
              {estimateError ? (
                <div
                  role="status"
                  className="border border-[#92400E]/30 bg-[#FEF3C7] px-3 py-2 font-mono-num text-xs text-[#92400E]"
                >
                  <span className="font-semibold uppercase">Estimate note: </span>
                  {estimateError}
                </div>
              ) : null}

              <TelemetryStrip sales={sales} result={valuationResult} totalCached={market.totalCached} />

              <SalesAndListingPanel
                listing={listing}
                sales={sales}
                validationErrors={valuationResult?.errors ?? []}
                onEstimateListing={handleEstimateListing}
                onAddSale={handleAddSale}
                onRemoveSale={handleRemoveSale}
                onImportSales={handleImportSales}
                mode="live"
                liveSalesProps={liveSalesProps}
                onModelSelect={handleModelSelect}
                valuationResult={valuationResult}
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <DepreciationForecast
                    sales={sales}
                    listing={listing}
                    valuationResult={valuationResult}
                  />
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      <FormulaComparisonView
        isOpen={isComparisonOpen}
        onClose={() => setIsComparisonOpen(false)}
        result={valuationResult}
        listing={listing}
        sales={sales}
      />
    </>
  );
}

export default App;
