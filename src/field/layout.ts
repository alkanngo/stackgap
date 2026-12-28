/**
 * Where every dot goes. One pitch and one dot size for the whole field, in whole
 * device pixels, so that area means the same on both sides of the line.
 *
 * Short of the line, everything stands against the rule: one bar per skill that
 * moves ads, then the rest by how many skills they lack. Over the line, one
 * block. Ads without a score wait below, outside the composition.
 */
import { MAX_ROWS, restGroups, type FieldModel } from "./model";

/** Where the rule sits, as a share of the width. */
export const LINE_AT = 0.7;

/**
 * Fixed heights in CSS pixels, shared with `.field` in globals.css so that the
 * server can render the rows where the dots will be.
 */
export const GEOMETRY = {
  wide: { head: 48, row: 52, main: 640, quiet: 150, labels: 232, maxPitch: 9 },
  narrow: { head: 48, row: 72, main: 800, quiet: 190, labels: 0, maxPitch: 6 },
} as const;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored" | `row${number}`;

export type Group = {
  key: GroupKey;
  ads: number[];
  /** For a row: the far end of its bar. */
  barLeft?: number;
  /** The area a finger can hit. */
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type FieldLayout = {
  width: number;
  height: number;
  lineX: number;
  narrow: boolean;
  dpr: number;
  /** Grid step and dot diameter in device pixels. */
  pitch: number;
  dot: number;
  /** Dot centres in CSS pixels. */
  x: Float32Array;
  y: Float32Array;
  groups: Group[];
  /** The bottom of the block over the line, including `ghosts` more dots. */
  overBottom: (ghosts: number) => number;
  /** Where the n-th dot of the block over the line goes. */
  overSlot: (n: number) => { x: number; y: number };
};

const BLOCK_GAP = 14;
const NARROW_LABEL = 24;

export function layoutField(
  model: FieldModel,
  width: number,
  dpr: number,
  narrow: boolean,
): FieldLayout {
  const g = narrow ? GEOMETRY.narrow : GEOMETRY.wide;
  const rest = restGroups(model);
  const scored = model.n - rest.unscored.length;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const lineX = snap(width * LINE_AT);

  for (let pitchPx = Math.floor(g.maxPitch * dpr); pitchPx >= 2; pitchPx--) {
    const p = pitchPx / dpr;
    const gap = snap(narrow ? 6 : 10);
    const right = lineX - gap;
    const cols = Math.floor((right - g.labels) / p);
    const overCols = Math.floor((width - lineX - gap) / p);
    const quietCols = Math.floor(width / p);
    if (cols < 1 || overCols < 1) continue;

    const barTop = narrow ? 46 : 8;
    const thick = Math.max(1, Math.floor((narrow ? 24 : 36) / p));
    const restTop = g.head + MAX_ROWS * g.row + BLOCK_GAP;
    const label = narrow ? NARROW_LABEL : 0;
    // Room for any split of the scored ads, so the dots keep their size when the stack changes.
    const worst = restTop + 3 * (label + BLOCK_GAP) + (Math.ceil(scored / cols) + 2) * p;
    const quietTop = g.main + (narrow ? 76 : 48);
    if (worst > g.main) continue;
    if (quietTop + Math.ceil(rest.unscored.length / quietCols) * p > g.main + g.quiet) continue;
    if (model.rows.some((row) => Math.ceil(row.ads.length / thick) > cols)) continue;
    const overTop = g.head + barTop;
    if (overTop + Math.ceil(model.over.length / overCols) * p > g.main) continue;

    const x = new Float32Array(model.n);
    const y = new Float32Array(model.n);
    const groups: Group[] = [];

    model.rows.forEach((row, r) => {
      const top = g.head + r * g.row;
      row.ads.forEach((i, k) => {
        x[i] = right - (Math.floor(k / thick) + 0.5) * p;
        y[i] = top + barTop + ((k % thick) + 0.5) * p;
      });
      groups.push({
        key: `row${r}`,
        ads: row.ads,
        barLeft: right - Math.ceil(row.ads.length / thick) * p,
        left: 0,
        top,
        right: lineX,
        bottom: top + g.row,
      });
    });

    let top = restTop;
    for (const key of ["one", "two", "more"] as const) {
      const ads = rest[key];
      const start = top;
      top += label;
      ads.forEach((i, k) => {
        x[i] = right - ((k % cols) + 0.5) * p;
        y[i] = snap(top) + (Math.floor(k / cols) + 0.5) * p;
      });
      // tall enough for its label, which sits beside it on wide screens
      top += Math.max(Math.ceil(ads.length / cols) * p, narrow ? 0 : 46);
      groups.push({ key, ads, left: 0, top: start, right: lineX, bottom: top });
      top += BLOCK_GAP;
    }
    if (top - BLOCK_GAP > g.main) continue;

    const overLeft = lineX + gap;
    const overSlot = (k: number) => ({
      x: overLeft + ((k % overCols) + 0.5) * p,
      y: overTop + (Math.floor(k / overCols) + 0.5) * p,
    });
    model.over.forEach((i, k) => {
      const at = overSlot(k);
      x[i] = at.x;
      y[i] = at.y;
    });
    const overBottom = (ghosts: number) =>
      overTop + Math.ceil((model.over.length + ghosts) / overCols) * p;
    groups.push({
      key: "over",
      ads: model.over,
      left: lineX,
      top: g.head,
      right: width,
      bottom: overBottom(0) + 12,
    });

    rest.unscored.forEach((i, k) => {
      x[i] = ((k % quietCols) + 0.5) * p;
      y[i] = quietTop + (Math.floor(k / quietCols) + 0.5) * p;
    });
    groups.push({
      key: "unscored",
      ads: rest.unscored,
      left: 0,
      top: g.main,
      right: width,
      bottom: g.main + g.quiet,
    });

    return {
      width,
      height: g.main + g.quiet,
      lineX,
      narrow,
      dpr,
      pitch: pitchPx,
      dot: Math.max(2, Math.round(pitchPx * 0.76)),
      x,
      y,
      groups,
      overBottom,
      overSlot,
    };
  }
  throw new RangeError("field too small for this many ads");
}
