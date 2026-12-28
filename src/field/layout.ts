/**
 * Where every dot goes. One pitch and one dot size for the whole field, in whole
 * device pixels, so that area means the same on both sides of the line.
 *
 * Everything meets at the line. Left of it: one bar per skill that moves ads,
 * then the rest as blocks by how many skills they lack. Right of it: the ads
 * over the line, a solid block as tall as a bar that grows outwards, column by
 * column. Ads without a score wait below.
 */
import { MAX_ROWS, restGroups, type FieldModel } from "./model";

/** Where the rule sits, as a share of the width. */
export const LINE_AT = 0.7;

/** Dot rows in one bar, and in the first band of the block over the line. */
export const THICK = 5;

/**
 * The three compositions, by viewport. The numbers are repeated in `.field` in
 * globals.css, which sets the field's height from them before anything is drawn:
 * the pitch is `cols` dots across the short side.
 */
export const MODES = {
  phone: { cols: 34, maxPitch: 9 },
  tablet: { cols: 60, maxPitch: 9 },
  wide: { cols: 84, maxPitch: 10 },
} as const;

export type Mode = keyof typeof MODES;

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

/** Fixed places, in CSS pixels. `row` is null where a row's height follows the pitch. */
const PLACES = {
  /** Words and controls sit beside the bars: captions are inline. */
  wide: { rows: 164, row: 62, barTop: 0, restGap: 14, quietHead: 40 },
  /** Captions above each bar. */
  stacked: { rows: 140, row: null, barTop: 48, restGap: 10, quietHead: 64 },
} as const;

/** The width `.words` takes at the left of a wide field. */
const WORDS = 336;
const LABEL = 26;
const BLOCK_GAP = 12;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored" | `row${number}`;

export type Group = {
  key: GroupKey;
  ads: number[];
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
  mode: Mode;
  dpr: number;
  /** Grid step and dot diameter in device pixels. */
  pitch: number;
  dot: number;
  /** Dot centres in CSS pixels. */
  x: Float32Array;
  y: Float32Array;
  groups: Group[];
  /** Where the field's composition ends and the unscored ads begin. */
  main: number;
  /** The ads over the line in the order of their places: hand it to the next layout. */
  overOrder: number[];
  /** The bottom of the block over the line, including `ghosts` more dots. */
  overBottom: (ghosts: number) => number;
  /** Where the n-th dot of the block over the line goes. */
  overSlot: (n: number) => { x: number; y: number };
};

export type Screen = { width: number; height: number; dpr: number; mode: Mode };

/**
 * Keeps those already over in their places and gives the newcomers the next
 * ones, each in its own dot row where possible, so that they travel straight.
 */
function overPlaces(model: FieldModel, before: FieldLayout | null): number[] {
  if (!before) return [...model.over];
  const over = new Set(model.over);
  const kept = before.overOrder.filter((i) => over.has(i));
  const were = new Set(kept);
  const fresh = model.over.filter((i) => !were.has(i)).sort((a, b) => before.x[b]! - before.x[a]!);
  const rows = new Map<number, number[]>();
  const rowOf = (y: number) => Math.round(((y - before.overSlot(0).y) * before.dpr) / before.pitch);
  for (const i of fresh) {
    const row = ((rowOf(before.y[i]!) % THICK) + THICK) % THICK;
    const queue = rows.get(row);
    if (queue) queue.push(i);
    else rows.set(row, [i]);
  }
  const taken = new Set<number>();
  let spare = 0;
  const next = (row: number) => {
    const queue = rows.get(row);
    while (queue?.length) {
      const i = queue.shift()!;
      if (!taken.has(i)) return i;
    }
    while (taken.has(fresh[spare]!)) spare++;
    return fresh[spare]!;
  };
  const order = [...kept];
  while (order.length < model.over.length) {
    const i = next(order.length % THICK);
    taken.add(i);
    order.push(i);
  }
  return order;
}

export function layoutField(
  model: FieldModel,
  screen: Screen,
  before: FieldLayout | null = null,
): FieldLayout {
  const { width, height, dpr, mode } = screen;
  const g = PLACES[mode === "wide" ? "wide" : "stacked"];
  const rest = restGroups(model);
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const lineX = snap(width * LINE_AT);
  const gap = snap(mode === "wide" ? 10 : 6);
  const right = lineX - gap;
  const overLeft = lineX + gap;
  const ideal = Math.min(MODES[mode].maxPitch, right / MODES[mode].cols);
  const overOrder = overPlaces(model, before);

  for (let pitchPx = Math.max(2, Math.floor(ideal * dpr)); pitchPx >= 2; pitchPx--) {
    const p = pitchPx / dpr;
    const cols = Math.floor(right / p);
    const overCols = Math.floor((width - overLeft) / p);
    const quietCols = Math.floor(width / p);
    if (cols < 1 || overCols < 1) continue;

    // a bar must fit between the line and the left edge (or the words, where they are beside it)
    const room = mode === "wide" ? right - WORDS : right;
    if (model.rows.some((row) => Math.ceil(row.ads.length / THICK) * p > room)) continue;

    const rowHeight = g.row ?? 60 + THICK * p;
    const quietHeight = g.quietHead + Math.ceil(rest.unscored.length / quietCols) * p + 4;
    const main = snap(height - quietHeight);
    const restTop = g.rows + MAX_ROWS * rowHeight + g.restGap;

    // the blocks stand on the foot of the composition, so no strip is left under them
    const blocks = (["one", "two", "more"] as const).map((key) => ({
      key,
      ads: rest[key],
      height: LABEL + Math.ceil(rest[key].length / cols) * p,
    }));
    const tall = blocks.reduce((sum, b) => sum + (b.ads.length ? b.height + BLOCK_GAP : 0), 0);
    let top = snap(main - tall);
    if (top < restTop) continue;

    const overTop = g.rows + g.barTop;
    const perBand = THICK * overCols;
    const overSlot = (k: number) => ({
      x: overLeft + ((Math.floor(k / THICK) % overCols) + 0.5) * p,
      y: overTop + (Math.floor(k / perBand) * THICK + (k % THICK) + 0.5) * p,
    });
    const overBottom = (ghosts: number) => {
      const n = model.over.length + ghosts;
      return overTop + Math.ceil(n / perBand) * THICK * p;
    };
    if (overBottom(0) > main) continue;

    const x = new Float32Array(model.n);
    const y = new Float32Array(model.n);
    const groups: Group[] = [];

    model.rows.forEach((row, r) => {
      const rowTop = g.rows + r * rowHeight;
      row.ads.forEach((i, k) => {
        x[i] = right - (Math.floor(k / THICK) + 0.5) * p;
        y[i] = rowTop + g.barTop + ((k % THICK) + 0.5) * p;
      });
      groups.push({
        key: `row${r}`,
        ads: row.ads,
        left: 0,
        top: rowTop,
        right: lineX,
        bottom: rowTop + rowHeight,
      });
    });

    for (const { key, ads, height: tallness } of blocks) {
      if (!ads.length) continue;
      const dotsTop = snap(top + LABEL);
      ads.forEach((i, k) => {
        x[i] = right - ((k % cols) + 0.5) * p;
        y[i] = dotsTop + (Math.floor(k / cols) + 0.5) * p;
      });
      groups.push({ key, ads, left: 0, top, right: lineX, bottom: top + tallness });
      top += tallness + BLOCK_GAP;
    }

    overOrder.forEach((i, k) => {
      const at = overSlot(k);
      x[i] = at.x;
      y[i] = at.y;
    });
    groups.push({
      key: "over",
      ads: model.over,
      left: lineX,
      top: g.rows,
      right: width,
      bottom: overBottom(0) + 12,
    });

    const quietTop = snap(main + g.quietHead);
    rest.unscored.forEach((i, k) => {
      x[i] = ((k % quietCols) + 0.5) * p;
      y[i] = quietTop + (Math.floor(k / quietCols) + 0.5) * p;
    });
    groups.push({
      key: "unscored",
      ads: rest.unscored,
      left: 0,
      top: main,
      right: width,
      bottom: height,
    });

    return {
      width,
      height,
      lineX,
      mode,
      dpr,
      pitch: pitchPx,
      dot: Math.max(2, Math.round(pitchPx * 0.8)),
      x,
      y,
      groups,
      main,
      overOrder,
      overBottom,
      overSlot,
    };
  }
  throw new RangeError("field too small for this many ads");
}

/** The height `.field` in globals.css gives the field, for tests of the layout. */
export function fieldHeight(mode: Mode, width: number, scored: number, unscored: number) {
  const gap = mode === "wide" ? 10 : 6;
  const p = Math.min(MODES[mode].maxPitch, (width * LINE_AT - gap) / MODES[mode].cols);
  const qcols = { phone: 50, tablet: 86, wide: 121 }[mode];
  const rows = mode === "wide" ? 488 : 140 + 5 * (60 + 5 * p) + 10;
  const main = rows + 114 + (scored / MODES[mode].cols + 2) * p;
  return (
    main + PLACES[mode === "wide" ? "wide" : "stacked"].quietHead + (unscored / qcols + 1) * p + 4
  );
}
