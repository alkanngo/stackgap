/**
 * The time axis of the chart. In panels, each run of drawable months has its own axis, and a lost
 * period between two of them is plain space; otherwise it is one axis of equal months.
 */
import type { Span } from "./model";

/** The space between two panels, in pixels. */
export const GAP = 24;
/** A panel is never narrower than one of this many months, so that a short one can be read. */
const NARROWEST = 12;

const length = (s: { from: number; to: number }) => s.to - s.from + 1;

export function timeScale(runs: readonly Span[], apart: boolean) {
  const from = runs[0]!.from;
  const to = runs[runs.length - 1]!.to;
  // Panels need something complete to show.
  const panels = apart && runs.some((s) => s.status !== "partial");
  const lost = panels ? runs.filter((s) => s.status === "partial") : [];

  /** The runs of months that are drawn: the whole period when there are no panels. */
  const stretches: { from: number; to: number }[] = [];
  if (!panels) stretches.push({ from, to });
  else {
    for (const s of runs) {
      if (s.status === "partial") continue;
      const last = stretches[stretches.length - 1];
      if (last && last.to === s.from - 1) last.to = s.to;
      else stretches.push({ from: s.from, to: s.to });
    }
  }

  const parts = [
    ...stretches.map((s) => ({
      ...s,
      weight: panels ? Math.max(length(s), NARROWEST) : length(s),
      px: 0,
    })),
    ...lost.map((s) => ({ from: s.from, to: s.to, weight: 0, px: GAP })),
  ].sort((a, b) => a.from - b.from);
  const fixed = lost.length * GAP;
  const whole = parts.reduce((sum, p) => sum + p.weight, 0);

  /** Where the boundary `month` months after the start stands, as a CSS length. */
  const at = (month: number): string => {
    let weight = 0;
    let px = 0;
    for (const p of parts) {
      const into = Math.min(length(p), Math.max(0, month - (p.from - from))) / length(p);
      weight += p.weight * into;
      px += p.px * into;
    }
    return fixed
      ? `calc((100% - ${fixed}px) * ${weight / whole} + ${px}px)`
      : `${(weight / whole) * 100}%`;
  };

  /** The middle of a run, as a share of the free width and the pixels of the breaks before it. */
  const middleOf = (run: { from: number; to: number }) => {
    let weight = 0;
    let px = 0;
    for (const p of parts) {
      if (p.from < run.from) {
        weight += p.weight;
        px += p.px;
      } else if (p.from === run.from) {
        weight += p.weight / 2;
        px += p.px / 2;
      }
    }
    return { share: weight / whole, px: px - fixed * (weight / whole) };
  };

  /** The month under a point `x` pixels into a plot `width` pixels wide. */
  const monthAt = (x: number, width: number): number => {
    let left = 0;
    let index = from;
    for (const p of parts) {
      const w = p.px + ((width - fixed) * p.weight) / whole;
      index = p.from + Math.min(length(p) - 1, Math.floor(((x - left) / w) * length(p)));
      if (x < left + w) break;
      left += w;
    }
    return Math.min(to, Math.max(from, index));
  };

  return { panels, lost, stretches, at, monthAt, middleOf };
}
