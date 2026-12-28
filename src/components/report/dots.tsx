/**
 * The dots of a frozen report, one per ad, drawn on the server from counts alone. A row of dots
 * is one dashed line, so thousands of them cost a few bytes each. Three widths, one shown.
 */
type Side = "short" | "over";

const SHOWN = ["sm:hidden", "max-sm:hidden min-[1180px]:hidden", "max-[1179px]:hidden"];
/** Pixels a side has for its dots on a phone, a tablet and a wide screen. */
const WIDTHS: Record<Side, readonly number[]> = { short: [230, 460, 720], over: [90, 190, 320] };

/** `n` dots at `pitch` pixels, meeting the line: short rows end at it, over rows start there. */
export function Dots({
  n,
  side,
  pitch,
  tone,
}: {
  n: number;
  side: Side;
  pitch: number;
  tone: "over" | "short" | "quiet";
}) {
  if (n === 0) return null;
  return WIDTHS[side].map((room, mode) => {
    const cols = Math.floor(room / pitch);
    const rows = Math.ceil(n / cols);
    const width = Math.min(n, cols);
    let d = "";
    for (let row = 0; row < rows; row++) {
      const here = Math.min(cols, n - row * cols);
      const x = (side === "short" ? width - here : 0) + 0.5;
      d += `M${x} ${row + 0.5}h${here - 1 + 0.01}`;
    }
    return (
      <svg
        key={mode}
        aria-hidden="true"
        viewBox={`0 0 ${width} ${rows}`}
        style={{ width: width * pitch }}
        className={`mt-1 block h-auto max-w-full ${side === "short" ? "ml-auto" : ""} ${tone === "quiet" ? "opacity-70" : ""} ${SHOWN[mode]}`}
      >
        <path
          d={d}
          fill="none"
          stroke={tone === "over" ? "var(--over-dot)" : `var(--dot-${tone})`}
          strokeWidth={0.8}
          strokeLinecap="round"
          strokeDasharray="0 1"
        />
      </svg>
    );
  });
}
