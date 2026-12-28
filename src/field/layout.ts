/**
 * Where every dot goes. One pitch and one dot size for the whole field, in whole
 * device pixels, so that area means the same on both sides of the line.
 *
 * Everything meets at the line. Left of it: one bar per skill that moves ads,
 * then the rest as blocks by how many skills they lack. Right of it: the ads
 * over the line, a solid block as tall as a bar that grows outwards, column by
 * column. Ads without a score wait below.
 */
import { restGroups, type FieldModel } from "./model";

/** Dot rows in one bar, and in the first band of the block over the line. */
export const THICK = 5;

/**
 * The three compositions, by viewport: where the line stands as a share of the
 * width, and the pitch as `cols` dots across the short side. `.field` in globals.css repeats these to place words before any dot.
 */
export const MODES = {
  // on a phone the line stands further left, to leave room for titles over it
  phone: { line: 0.58, cols: 48, maxPitch: 9 },
  tablet: { line: 0.7, cols: 60, maxPitch: 9 },
  wide: { line: 0.7, cols: 84, maxPitch: 10 },
} as const;

export type Mode = keyof typeof MODES;

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

/** Fixed places, in CSS pixels. `row` is null where a row's height follows the pitch. */
const PLACES = {
  /** Words and controls sit beside the bars: captions are inline. */
  wide: { rows: 196, row: 56, barTop: 0, restGap: 10, restTop: 440, quietHead: 40 },
  /** Captions above each bar. */
  stacked: { rows: 148, row: null, barTop: 48, restGap: 10, restTop: 190, quietHead: 64 },
} as const;

/** The width `.words` takes at the left of a wide field. */
const WORDS = 336;
/** Freed height up to this is not worth moving the page for. */
const SETTLE = 32;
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
  /** The ads over the line, dot row by dot row, from the line outwards. */
  overRows: number[][];
  /** The top of the block over the line. */
  overTop: number;
  /** The bottom of the block over the line, including `ghosts` more dots. */
  overBottom: (ghosts: number) => number;
  /** Where the n-th dot that would join the block over the line shows. */
  overSlot: (n: number) => { x: number; y: number };
};

export type Screen = { width: number; dpr: number; mode: Mode };

/**
 * The block over the line, dot row by dot row. Newcomers keep their dot row and
 * their order, take the places at the line and push the others outwards, so a bar
 * crosses as one solid thing and no dot passes through another.
 */
function arrange(model: FieldModel, before: FieldLayout | null): number[][] {
  const rows: number[][] = Array.from({ length: THICK }, () => []);
  if (!before) {
    model.over.forEach((i, k) => rows[k % THICK]!.push(i));
    return rows;
  }
  const over = new Set(model.over);
  const kept = before.overRows.map((row) => row.filter((i) => over.has(i)));
  const were = new Set(kept.flat());
  const origin = before.overTop;
  const length = kept.map((row) => row.length);
  const add = (i: number, row: number) => {
    rows[row]!.push(i);
    length[row]!++;
  };
  // the farthest from the line first: it ends up at the line
  for (const i of model.over
    .filter((i) => !were.has(i))
    .sort((a, b) => before.x[a]! - before.x[b]!)) {
    const step = Math.round(((before.y[i]! - origin) * before.dpr) / before.pitch - 0.5);
    const own = ((step % THICK) + THICK) % THICK;
    const shortest = length.indexOf(Math.min(...length));
    add(i, length[own]! - length[shortest]! > 1 ? shortest : own);
  }
  return rows.map((fresh, r) => [...fresh, ...kept[r]!]);
}

export function layoutField(
  model: FieldModel,
  screen: Screen,
  before: FieldLayout | null = null,
): FieldLayout {
  const { width, dpr, mode } = screen;
  const g = PLACES[mode === "wide" ? "wide" : "stacked"];
  const rest = restGroups(model);
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const lineX = snap(width * MODES[mode].line);
  const gap = snap(mode === "wide" ? 10 : 6);
  const right = lineX - gap;
  const overLeft = lineX + gap;
  const ideal = Math.min(MODES[mode].maxPitch, right / MODES[mode].cols);
  const overRows = arrange(model, before);
  const longest = Math.max(...overRows.map((row) => row.length));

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
    // under the rows, or under the words and controls where those are beside them
    const restTop = snap(Math.max(g.restTop, g.rows + model.rows.length * rowHeight + g.restGap));

    const blocks = (["one", "two", "more"] as const).map((key) => ({
      key,
      ads: rest[key],
      height: LABEL + Math.ceil(rest[key].length / cols) * p,
    }));
    const tall = blocks.reduce((sum, b) => sum + (b.ads.length ? b.height + BLOCK_GAP : 0), 0);
    const overTop = g.rows + g.barTop;
    const band = THICK * p;
    const overBottom = (ghosts: number) =>
      overTop + Math.ceil((longest + Math.ceil(ghosts / THICK)) / overCols) * band;
    // the composition ends where its masses do: nothing is kept empty
    const needed = snap(Math.max(restTop + tall, overBottom(0) + 12));
    // a row or two freed by a change stays as air, so what follows does not twitch
    const slack = before ? before.main - needed : -1;
    const main = slack >= 0 && slack <= SETTLE ? before!.main : needed;
    const height = snap(main + quietHeight);
    let top = restTop;

    /** The place `k` steps out from the line in one dot row of the block. */
    const place = (row: number, k: number) => ({
      x: overLeft + ((k % overCols) + 0.5) * p,
      y: overTop + Math.floor(k / overCols) * band + (row + 0.5) * p,
    });
    const overSlot = (n: number) => {
      const length = overRows.map((row) => row.length);
      let row = 0;
      for (let k = 0; k <= n; k++) {
        row = length.indexOf(Math.min(...length));
        length[row]!++;
      }
      return place(row, length[row]! - 1);
    };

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

    overRows.forEach((ads, row) =>
      ads.forEach((i, k) => {
        const at = place(row, k);
        x[i] = at.x;
        y[i] = at.y;
      }),
    );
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
      overRows,
      overTop,
      overBottom,
      overSlot,
    };
  }
  throw new RangeError("field too small for this many ads");
}
