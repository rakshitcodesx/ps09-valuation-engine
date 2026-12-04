import { useEffect, useRef, useState } from 'react';

export function Header({
  mode,
  isFallback,
  onModeChange,
  onOpenComparison,
  onReset,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handleClickOutside = (event) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#C2D0C6]/20 bg-[#0E1113]">
      <div className="mx-auto flex w-[calc(100%-24px)] items-center justify-between py-3.5 sm:w-[calc(100%-40px)] lg:w-[calc(100%-60px)]">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-lg font-bold tracking-wider text-white sm:text-xl">
            VALUATION // ENGINE
          </h1>
          {mode === 'live' && isFallback ? (
            <span
              role="status"
              className="border border-[#92400E]/30 bg-[#FEF3C7] px-2 py-0.5 font-mono-num text-[11px] font-semibold tracking-wider text-[#92400E]"
            >
              FALLBACK
            </span>
          ) : null}
        </div>

        <div className="relative" ref={menuWrapRef}>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close engine controls menu' : 'Open engine controls menu'}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-10 w-10 items-center justify-center border border-[#C2D0C6]/30 bg-[#0E1113] text-white transition-colors hover:border-[#A2C3CA] hover:text-[#A2C3CA] focus-visible:outline-2 focus-visible:outline-[#A2C3CA]"
          >
            <span className="material-symbols-outlined">
              {menuOpen ? 'close' : 'menu'}
            </span>
          </button>

          {menuOpen ? (
            <div
              role="dialog"
              aria-label="Engine menu"
              className="absolute right-0 mt-2 w-72 border border-[#C2D0C6] bg-white p-4 text-[#0E1113] shadow-lg"
            >
              <div className="space-y-4">
                <div>
                  <div className="mb-2 font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
                    ANALYSIS
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenComparison();
                    }}
                    className="flex w-full items-center justify-between border border-[#0E1113] bg-[#0E1113] px-3 py-2 font-display text-xs font-semibold tracking-wider text-white uppercase transition-colors hover:bg-[#1E2529]"
                  >
                    <span>MODEL COMPARISON</span>
                    <span className="font-mono-num text-[11px] text-[#A2C3CA]">
                      A vs B
                    </span>
                  </button>
                </div>

                <div className="border-t border-[#C2D0C6] pt-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono-num text-[11px] font-semibold tracking-wider text-[#0E1113]/70 uppercase">
                      DATA MODE
                    </span>
                    <span className="font-mono-num text-[11px] font-medium text-[#0E1113]/60 uppercase">
                      {mode === 'live' && isFallback ? 'FALLBACK -> LOCAL' : mode}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Data mode">
                    <button
                      type="button"
                      aria-pressed={mode === 'demo'}
                      onClick={() => onModeChange('demo')}
                      className={`border px-3 py-1.5 font-mono-num text-xs font-semibold uppercase transition-colors ${mode === 'demo'
                        ? 'border-[#0E1113] bg-[#0E1113] text-white'
                        : 'border-[#C2D0C6] bg-[#DCE5DE] text-[#0E1113] hover:bg-[#A2C3CA]'
                        }`}
                    >
                      DEMO
                    </button>
                    <button
                      type="button"
                      aria-pressed={mode === 'live'}
                      onClick={() => onModeChange('live')}
                      className={`border px-3 py-1.5 font-mono-num text-xs font-semibold uppercase transition-colors ${mode === 'live'
                        ? 'border-[#0E1113] bg-[#0E1113] text-white'
                        : 'border-[#C2D0C6] bg-[#DCE5DE] text-[#0E1113] hover:bg-[#A2C3CA]'
                        }`}
                    >
                      LIVE
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#C2D0C6] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      onReset();
                      setMenuOpen(false);
                    }}
                    className="w-full border border-[#0E1113] bg-[#A2C3CA] px-3 py-2 font-display text-xs font-semibold tracking-wider text-[#0E1113] uppercase transition-colors hover:bg-[#0E1113] hover:text-white"
                  >
                    RESET TO DEFAULT
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
