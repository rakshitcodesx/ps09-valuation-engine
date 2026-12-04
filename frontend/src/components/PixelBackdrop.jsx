import { useEffect, useRef } from 'react';
import { PixelSnow } from './PixelSnow';

export function PixelBackdrop() {
  const mtnCanvasRef = useRef(null);

  useEffect(() => {
    const mtnCanvas = mtnCanvasRef.current;
    if (mtnCanvas && mtnCanvas.getContext) {
      const mCtx = mtnCanvas.getContext('2d');
      if (!mCtx) return;
      mCtx.imageSmoothingEnabled = false;
      mCtx.clearRect(0, 0, mtnCanvas.width, mtnCanvas.height);
      const mw = mtnCanvas.width;
      const mh = mtnCanvas.height;
      const step = 8;

      // Secondary muted shadow ridge
      const backCols = 28;
      const backBaseX = mw - backCols * step - 128;
      mCtx.fillStyle = 'rgba(14, 17, 19, 0.22)';
      for (let c = 0; c < backCols; c++) {
        const dist = Math.abs(c - 13);
        const hBlocks = Math.max(0, 16 - Math.floor(dist * 1.15));
        if (hBlocks > 0) {
          mCtx.fillRect(backBaseX + c * step, mh - hBlocks * step, step, hBlocks * step);
        }
      }

      // Primary obsidian peak with glacier-blue snowcap tip
      const cols = 40;
      const peakCol = 21;
      const maxH = 24;
      const baseX = mw - cols * step;
      for (let c = 0; c < cols; c++) {
        const dist = Math.abs(c - peakCol);
        const jitter = c % 3 === 0 ? 1 : 0;
        const hBlocks = Math.max(1, maxH - Math.floor(dist * 1.08) - jitter);
        const colX = baseX + c * step;
        const colTopY = mh - hBlocks * step;

        mCtx.fillStyle = 'rgba(14, 17, 19, 0.9)';
        mCtx.fillRect(colX, colTopY, step, hBlocks * step);

        if (dist <= 5 && hBlocks >= 18) {
          const capBlocks = Math.max(1, 6 - dist);
          mCtx.fillStyle = '#A2C3CA';
          mCtx.fillRect(colX, colTopY, step, capBlocks * step);
        }
      }
    }
  }, []);

  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
        <PixelSnow
          color="#0E1113"
          lightMode={true}
          variant="snowflake"
          density={0.45}
          speed={1}
          wind={0.25}
          pixelSize={3}
          mouseInteraction={true}
          opacity={0.75}
        />
      </div>
      <canvas
        id="pixel-mountain"
        ref={mtnCanvasRef}
        width={420}
        height={224}
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 right-0 z-0 h-[184px] w-[345px] max-w-full sm:h-[205px] sm:w-[384px]"
        style={{ imageRendering: 'pixelated' }}
      />
    </>
  );
}

export function PixelCornerAccent({ color = '#0E1113', className = '' }) {
  // Crisp pixel blocks (px = 4) on a 48x28 grid matching the stippled top-left corner cluster
  const blocks = [
    // Dense top-left anchor cluster
    [0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 0.85],
    [0, 1, 1], [1, 1, 0.9], [2, 1, 0.45], [3, 1, 0.8],
    [0, 2, 0.85], [1, 2, 0.25], [2, 2, 0.65],
    [0, 3, 0.55], [2, 3, 0.45],
    // Stepping stipple specks along top edge
    [5, 0, 0.95], [6, 0, 0.35], [7, 0, 0.55],
    [6, 1, 0.5],
    [9, 0, 0.4],
    // Stepping stipple specks along left edge
    [0, 5, 0.45], [1, 5, 0.35],
    [1, 6, 0.4],
  ];

  const px = 4;

  return (
    <svg
      width="48"
      height="28"
      viewBox="0 0 48 28"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`absolute top-0 left-0 pointer-events-none select-none ${className}`}
    >
      {blocks.map(([gx, gy, opacity], idx) => (
        <rect
          key={`${gx}-${gy}-${idx}`}
          x={gx * px}
          y={gy * px}
          width={px}
          height={px}
          fill={color}
          fillOpacity={opacity}
        />
      ))}
    </svg>
  );
}
