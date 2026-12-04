/**
 * BackendEmptyState — full-page placeholder shown when the backend is
 * unreachable or has not yet scraped any real listings.
 *
 * Shows a clear error reason (if any) and a prominent SYNC LIVE MARKET DATA
 * button that triggers POST /api/sales/refresh.
 */

export function BackendEmptyState({ status, error, isSyncing, syncError, onSync }) {
  const isError = status === "error";
  const isLoading = status === "loading" || (status === "idle");

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      {/* Icon block */}
      <div
        aria-hidden="true"
        className="flex h-16 w-16 items-center justify-center border border-[#C2D0C6] bg-[#DCE5DE]"
      >
        <span className="font-mono-num text-2xl font-bold text-[#0E1113]/40">
          {isLoading ? "⟳" : "!"}
        </span>
      </div>

      {/* Heading */}
      <div>
        <div className="font-mono-num text-xs font-semibold tracking-wider text-[#0E1113]/50 uppercase">
          [ VALUATION // ENGINE ]
        </div>
        <h2 className="mt-2 font-display text-xl font-bold text-[#0E1113]">
          {isLoading
            ? "Loading market data…"
            : isError
              ? "No real market data available"
              : "No listings scraped yet"}
        </h2>
      </div>

      {/* Error detail */}
      {(isError || syncError) ? (
        <div className="max-w-md border border-[#9F1239]/30 bg-[#FFE4E6] px-4 py-3 font-mono-num text-xs text-[#9F1239]">
          <div className="font-semibold uppercase">Backend error</div>
          <div className="mt-1 break-words">{syncError || error}</div>
        </div>
      ) : null}

      {/* Description */}
      {!isLoading ? (
        <p className="max-w-sm font-mono-num text-xs leading-relaxed text-[#0E1113]/60">
          Valuation // Engine requires real scraped listings from Amazon India
          renewed/refurbished smartphone listings. Click below to fetch live
          market data now.
        </p>
      ) : null}

      {/* CTA */}
      {!isLoading ? (
        <button
          type="button"
          disabled={isSyncing}
          onClick={onSync}
          className="border border-[#0E1113] bg-[#0E1113] px-6 py-3 font-display text-sm font-semibold tracking-wider text-white uppercase transition-colors hover:bg-[#1E2529] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSyncing ? "SCRAPING MARKET DATA…" : "SYNC LIVE MARKET DATA"}
        </button>
      ) : null}
    </div>
  );
}
