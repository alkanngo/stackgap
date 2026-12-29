/**
 * The time axis of the chart. Months are equally wide, except where lost periods are cut out:
 * each of those is then a break of one fixed width, and the other months share the rest.
 */
import type { Span } from "./model";

/** The width of an axis break, in pixels. */
export const BREAK = 32;

const length = (s: Span) => s.to - s.from + 1;

export function timeScale(runs: readonly Span[], compress: boolean) {
  const from = runs[0]!.from;
  const to = runs[runs.length - 1]!.to;
  const n = to - from + 1;
  const lost = compress ? runs.filter((s) => s.status === "partial") : [];
  // A period with nothing complete in it has nothing to give the width to.
  const breaks = lost.reduce((sum, s) => sum + length(s), 0) < n ? lost : [];
  const drawn = n - breaks.reduce((sum, s) => sum + length(s), 0);
  const fixed = breaks.length * BREAK;

  /** Where the boundary `month` months after the start stands, as a CSS length. */
  const at = (month: number): string => {
    if (!breaks.length) return `${(month / n) * 100}%`;
    let hidden = 0;
    let passed = 0;
    for (const s of breaks) {
      const into = Math.min(length(s), Math.max(0, month - (s.from - from)));
      hidden += into;
      passed += into / length(s);
    }
    return `calc((100% - ${fixed}px) * ${(month - hidden) / drawn} + ${passed * BREAK}px)`;
  };

  /** The month under a point `x` pixels into a plot `width` pixels wide. */
  const monthAt = (x: number, width: number): number => {
    let index = from + Math.floor((x / width) * n);
    if (breaks.length) {
      let left = 0;
      for (const s of runs) {
        const w = breaks.includes(s) ? BREAK : ((width - fixed) * length(s)) / drawn;
        index = s.from + Math.min(length(s) - 1, Math.floor(((x - left) / w) * length(s)));
        if (x < left + w) break;
        left += w;
      }
    }
    return Math.min(to, Math.max(from, index));
  };

  /** The runs of months that are drawn to scale: the whole period when nothing is cut out. */
  const stretches: { from: number; to: number }[] = [];
  if (!breaks.length) stretches.push({ from, to });
  else {
    for (const s of runs) {
      if (breaks.includes(s)) continue;
      const last = stretches[stretches.length - 1];
      if (last && last.to === s.from - 1) last.to = s.to;
      else stretches.push({ from: s.from, to: s.to });
    }
  }

  return { breaks, stretches, at, monthAt };
}
