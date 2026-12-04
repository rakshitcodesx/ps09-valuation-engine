const BASE_URL = (import.meta.env.VITE_BACKEND_URL || "http://localhost:8000").replace(/\/$/, "");

export async function apiFetch(path, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });

    if (!res.ok) {
      // Extract FastAPI's { detail: "..." } body for a useful error message.
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (typeof body?.detail === "string" && body.detail.length > 0) {
          detail = body.detail;
        }
      } catch {
        // body was not JSON — keep the default "HTTP NNN" message
      }
      throw new Error(detail);
    }

    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch the current cached scraped sales from the backend.
 * Returns { scraped_at, source, record_count, sales[], total_cached? } or throws.
 *
 * @param {{ brand?: string, model?: string }} [filter] - optional phone family filter
 * @param {number} [timeoutMs]
 */
export function fetchLiveSales(filter = {}, timeoutMs = 10000) {
  const params = new URLSearchParams();
  if (filter.brand) params.append("brand", filter.brand);
  if (filter.model) params.append("model", filter.model);
  const queryString = params.toString();
  const path = queryString ? `/api/sales?${queryString}` : "/api/sales";
  return apiFetch(path, {}, timeoutMs);
}

/**
 * Force a fresh scrape run on the backend and return new real listings.
 * Returns { scraped_at, source, record_count, sales[] } or throws.
 *
 * @param {{ brand?: string, model?: string }} [filter] - optional phone family filter
 * @param {number} [timeoutMs]
 */
export function refreshLiveSales(filter = {}, timeoutMs = 60000) {
  const body = {};
  if (filter.brand) body.brand = filter.brand;
  if (filter.model) body.model = filter.model;
  return apiFetch(
    "/api/sales/refresh",
    { method: "POST", body: JSON.stringify(body) },
    timeoutMs
  );
}

/**
 * Run the dual-method valuation against the given sales and listing.
 * Returns an EstimateResponse or throws.
 */
export function postEstimate(sales, listing, ridgeLambda = 1.0) {
  return apiFetch(
    "/api/estimate",
    {
      method: "POST",
      body: JSON.stringify({ sales, listing, ridge_lambda: ridgeLambda }),
    },
    12000
  );
}
