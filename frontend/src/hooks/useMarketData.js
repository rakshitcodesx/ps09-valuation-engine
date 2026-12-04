/**
 * useMarketData — single source of truth for real scraped sales.
 *
 * All data comes from the FastAPI backend (/api/sales, /api/sales/refresh).
 * There is no demo mode, no mock fallback, and no synthetic data.
 *
 * State shape
 * -----------
 *   status       "idle" | "loading" | "ready" | "error"
 *   sales        SaleRecord[]  — real scraped listings (may be [])
 *   scrapedAt    ISO string or null
 *   source       string — domain label from backend (e.g. "amazon.in")
 *   recordCount  number — count of current sales (filtered or unfiltered)
 *   totalCached  number | null — total unfiltered count when brand/model filter is active
 *   error        string or null — set when status === "error"
 *   isSyncing    boolean — true while a /refresh POST is in flight
 *   syncError    string or null — last refresh error (independent of initial load)
 *
 * Methods
 * -------
 *   loadSales(filter)   fetch cached sales (GET /api/sales?brand=...&model=...);
 *                       called on mount or when brand/model changes
 *   refreshSales(filter) force live scrape (POST /api/sales/refresh); returns
 *                       the new SaleRecord[] array or null on failure
 */

import { useState, useCallback } from "react";
import { fetchLiveSales, refreshLiveSales } from "../lib/api";

export function useMarketData() {
  const [status, setStatus] = useState("idle");
  const [sales, setSales] = useState([]);
  const [scrapedAt, setScrapedAt] = useState(null);
  const [source, setSource] = useState(null);
  const [recordCount, setRecordCount] = useState(0);
  const [totalCached, setTotalCached] = useState(null);
  const [error, setError] = useState(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);

  const _applyPayload = useCallback((payload) => {
    const rows = Array.isArray(payload?.sales) ? payload.sales : [];
    setSales(rows);
    setScrapedAt(payload?.scraped_at ?? null);
    setSource(payload?.source ?? null);
    setRecordCount(payload?.record_count ?? rows.length);
    setTotalCached(payload?.total_cached ?? null);
  }, []);

  const loadSales = useCallback(async (filter = {}) => {
    setStatus("loading");
    setError(null);
    try {
      const payload = await fetchLiveSales(filter);
      _applyPayload(payload);
      setStatus("ready");
      return Array.isArray(payload?.sales) ? payload.sales : [];
    } catch (err) {
      setStatus("error");
      setError(err?.message ?? "Could not reach the backend.");
      return null;
    }
  }, [_applyPayload]);

  const refreshSales = useCallback(async (filter = {}) => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const payload = await refreshLiveSales(filter);
      _applyPayload(payload);
      setStatus("ready");
      return Array.isArray(payload?.sales) ? payload.sales : [];
    } catch (err) {
      setSyncError(err?.message ?? "Refresh failed.");
      return null;
    } finally {
      setIsSyncing(false);
    }
  }, [_applyPayload]);

  return {
    status,
    sales,
    scrapedAt,
    source,
    recordCount,
    totalCached,
    error,
    isSyncing,
    syncError,
    loadSales,
    refreshSales,
  };
}
