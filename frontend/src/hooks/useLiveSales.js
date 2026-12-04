import { useState, useCallback } from "react";
import { fetchLiveSales, refreshLiveSales } from "../lib/api";

/**
 * Manages fetching and refreshing live scraped sales from the backend.
 *
 * Returns:
 *   syncing       – true while a network request is in flight
 *   syncError     – string message if the last request failed, else null
 *   scrapedAt     – ISO timestamp string of the last successful cache, or null
 *   recordCount   – number of records in the last successful response
 *   fetchSales    – async () => SaleRecord[] | null  (uses GET /api/sales)
 *   triggerRefresh – async () => SaleRecord[] | null  (uses POST /api/sales/refresh)
 */
export function useLiveSales() {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [scrapedAt, setScrapedAt] = useState(null);
  const [recordCount, setRecordCount] = useState(0);

  const _run = useCallback(async (apiFn) => {
    setSyncing(true);
    setSyncError(null);
    try {
      const payload = await apiFn();
      setScrapedAt(payload.scraped_at ?? null);
      setRecordCount(payload.record_count ?? (payload.sales?.length ?? 0));
      return Array.isArray(payload.sales) ? payload.sales : null;
    } catch (err) {
      setSyncError(err?.message ?? "Network error");
      return null;
    } finally {
      setSyncing(false);
    }
  }, []);

  const fetchSales = useCallback(() => _run(fetchLiveSales), [_run]);
  const triggerRefresh = useCallback(() => _run(refreshLiveSales), [_run]);

  return { syncing, syncError, scrapedAt, recordCount, fetchSales, triggerRefresh };
}
