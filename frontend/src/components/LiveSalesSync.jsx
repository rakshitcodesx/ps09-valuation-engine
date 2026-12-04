/**
 * LiveSalesSync — subtle sync strip shown only in LIVE mode.
 *
 * Renders a slim one-line bar beneath the Past Sales card header with:
 *   • last-synced timestamp
 *   • record count
 *   • a "SYNC" button that calls onRefresh
 *   • inline error/loading states
 *
 * No new colours or layout atoms are introduced — stays within the existing
 * Orbit Sage Daylight palette (#0E1113, #A2C3CA, #C2D0C6, #DCE5DE).
 */

export function LiveSalesSync({ syncing, syncError, scrapedAt, recordCount, onSync }) {
  const timeLabel = scrapedAt
    ? new Date(scrapedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="flex items-center justify-between gap-3 border-t border-[#C2D0C6] bg-[#E9EFEA] px-3 py-1.5">
      <span className="font-mono-num text-[10px] text-[#0E1113]/60 tabular-nums">
        {syncing ? (
          "SYNCING…"
        ) : syncError ? (
          <span className="text-[#9F1239]">SYNC ERROR — {syncError}</span>
        ) : timeLabel ? (
          <>
            LIVE · {recordCount} records · synced {timeLabel}
          </>
        ) : (
          "LIVE · not yet synced"
        )}
      </span>

      <button
        type="button"
        disabled={syncing}
        onClick={onSync}
        className="border border-[#C2D0C6] bg-white px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase text-[#0E1113] transition-colors hover:border-[#0E1113] hover:bg-[#A2C3CA] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {syncing ? "…" : "SYNC"}
      </button>
    </div>
  );
}
