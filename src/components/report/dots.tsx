/**
 * The dots of a frozen report: the same pitch and the same meeting at the line as
 * the Field, drawn on the server from counts alone. A row of dots is one dashed
 * line, so thousands of them cost a few bytes each. Three sizes, one shown.
 */
import { MODES, THICK, type Mode } from "@/field/layout";

/** Columns a block may use left of the line. On wide screens the words take the rest. */
const LEFT_COLS: Record<Mode, number> = { phone: MODES.phone.cols, tablet: 60, wide: 48 };
/** Columns on the over side: three tenths of the width against seven. */
const OVER_COLS: Record<Mode, number> = { phone: 16, tablet: 24, wide: 34 };

const SHOWN: Record<Mode, string> = {
  phone: "sm:hidden",
  tablet: "max-sm:hidden min-[1180px]:hidden",
  wide: "max-[1179px]:hidden",
};

/** `n` dots in a row, the first centred at (x, y); one unit is one pitch. */
const run = (x: number, y: number, n: number) => `M${x} ${y}h${n - 1 + 0.01}`;

/** Rows filled from the line leftwards. */
function left(n: number, cols: number) {
  let d = "";
  for (let row = 0; row * cols < n; row++) {
    const here = Math.min(cols, n - row * cols);
    d += run(cols - here + 0.5, row + 0.5, here);
  }
  return { d, width: cols, height: Math.ceil(n / cols) };
}

/** Columns as tall as a bar, growing outwards from the line. */
function over(n: number, cols: number) {
  let d = "";
  const perBand = cols * THICK;
  for (let band = 0; band * perBand < n; band++) {
    const here = Math.min(perBand, n - band * perBand);
    for (let row = 0; row < Math.min(THICK, here); row++) {
      const long = Math.floor(here / THICK) + Number(row < here % THICK);
      d += run(0.5, band * THICK + row + 0.5, long);
    }
  }
  return { d, width: cols, height: Math.ceil(n / perBand) * THICK };
}

/** Rows filled from the left edge, across the whole width. */
function across(n: number, cols: number) {
  let d = "";
  for (let row = 0; row * cols < n; row++) d += run(0.5, row + 0.5, Math.min(cols, n - row * cols));
  return { d, width: cols, height: Math.ceil(n / cols) };
}

const QUIET_COLS: Record<Mode, number> = { phone: 59, tablet: 86, wide: 121 };

/** `full` takes the whole side on wide screens too: for blocks that start below the words. */
export function Dots({
  n,
  side,
  full = false,
}: {
  n: number;
  side: "short" | "over" | "quiet";
  full?: boolean;
}) {
  if (n === 0) return null;
  return (["phone", "tablet", "wide"] as const).map((mode) => {
    const { d, width, height } =
      side === "short"
        ? left(n, full ? MODES[mode].cols : LEFT_COLS[mode])
        : side === "over"
          ? over(n, OVER_COLS[mode])
          : across(n, QUIET_COLS[mode]);
    return (
      <svg
        key={mode}
        aria-hidden="true"
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: `calc(${width} * var(--p))` }}
        className={`mt-1 block max-w-full ${side === "short" ? "ml-auto" : ""} ${SHOWN[mode]}`}
      >
        <path
          d={d}
          fill="none"
          stroke={side === "over" ? "var(--over-dot)" : `var(--dot-${side})`}
          strokeWidth={0.8}
          strokeLinecap="round"
          strokeDasharray="0 1"
        />
      </svg>
    );
  });
}
