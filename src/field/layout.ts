/**
 * Where every dot goes. The page lays out in normal flow, with an empty box for the mass, one for
 * the pile and one for the ads without a score; the boxes are measured and filled here, with the
 * same geometry as the picture of a report (@/lib/dot-grid). So no dot can land on words.
 */
import { columnCell, rowCell } from "../lib/dot-grid";
import { restGroups, type FieldModel } from "./model";

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

export type Mode = "phone" | "tablet" | "wide";

/**
 * The mass, short of the line: one grid for every ad, the same pitch and dot in all three groups,
 * which stand side by side from the far edge to the line. Nearness is told by tone and place only.
 * `aspect` is the box, `gap` the columns left between groups, `min` the columns a group takes at
 * least, which is room for its head.
 */
export const MASS_SHAPES = {
  phone: { aspect: 0.76, gap: 2, min: 9 },
  wide: { aspect: 2.2, gap: 4, min: 9 },
} as const;

export const massShape = (mode: Mode) => MASS_SHAPES[mode === "phone" ? "phone" : "wide"];

/**
 * The mass in grid units, for groups of `counts` ads, far to near: as few rows as hold `total`,
 * which is every ad with a score, so that the pitch is one in every state. `used` is each group's
 * columns of dots and `spans` the columns it takes: the same gap, `between`, lies before each but
 * the first, and a group of a few ads takes more only where its head needs the room.
 */
export function massGrid(
  counts: readonly number[],
  total: number,
  { aspect, gap, min }: { aspect: number; gap: number; min: number },
) {
  let rows = 1;
  let cols = Math.floor(aspect);
  // room for each group's part column, the two gaps, and the head of the nearest group, which
  // may hold only a few ads
  while (cols < Math.ceil(total / rows) + 3 + gap + min) {
    rows++;
    cols = Math.floor(rows * aspect);
  }
  const used = counts.map((n) => Math.ceil(n / rows));
  const gaps = Math.max(0, used.filter((width) => width > 0).length - 1);
  const room = (taken: readonly number[]) =>
    gaps ? (cols - taken.reduce((sum, width) => sum + width, 0)) / gaps : 0;
  const even = room(used);
  const first = used.findIndex((width) => width > 0);
  // a nearer group of a few ads takes more than its dots only as far as the others can spare:
  // the grid, and so the pitch, stays the same whatever the groups hold
  const short = used.map((width, k) =>
    width && k !== first ? Math.max(0, min - even - width) : 0,
  );
  const wanted = short.reduce((sum, width) => sum + width, 0);
  const spare = Math.max(0, cols - used.reduce((sum, width) => sum + width, 0) - gap * gaps);
  const share = wanted > spare ? spare / wanted : 1;
  const spans = used.map((width, k) => width + short[k]! * share);
  return { rows, cols, used, spans, between: room(spans) };
}

/** A match is the same dot, a little larger, so that a few of them are not lost. */
const PILE = { phone: 2.25, tablet: 1.6, wide: 1.75 };
/** The air after each ten of a wider pile, in cells. */
const TEN_APART = 0.6;
/** A pile is so many to a row, or so many tens of them when it is large: a block to be counted. */
const TEN = 10;
/** Air between their label and the newcomers under it. */
const NEWS_AIR = 6;

/** The share of a grid step a dot fills. */
const DOT = 0.78;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored";

export type BoxKey = "mass" | "over" | "unscored";

/** A measured box, in CSS pixels from the top left of the field. */
export type Box = { key: BoxKey; left: number; top: number; width: number; height: number };

export type Frame = {
  width: number;
  height: number;
  lineX: number;
  dpr: number;
  mode: Mode;
  /** The top of the words under the pile, where some stand past the line. */
  floor?: number;
  /** How high the words for the newcomers are set, as measured; 0 when there are none. */
  newsHeight?: number;
};

export type Group = {
  key: GroupKey;
  ads: number[];
  /** The area a finger can hit. */
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type FieldLayout = Frame & {
  /** Dot centres in CSS pixels, and diameters in device pixels. */
  x: Float32Array;
  y: Float32Array;
  size: Uint8Array;
  /** How far from the line: 0 one skill short (or over, or without a score), 1 two, 2 more. */
  far: Uint8Array;
  /** Of an ad short of the line: its place in its group's grid, counted from the line; else -1. */
  slot: Int32Array;
  /** The grid step of the farthest group, in CSS pixels. */
  step: number;
  /** Between these, right of the line, there are no words: where a flight may cross. */
  clear: number;
  floor?: number;
  groups: Group[];
  /** The ads over the line in the order they are piled. */
  pile: number[];
  /**
   * How many at the end of the pile are the latest add's and stand as a block of their own, and
   * where its label goes. Until the next change.
   */
  news: number;
  newsTop: number;
  /** The model this was laid out for. */
  of: FieldModel;
};

/** Under the words by this much: a dot's radius and a little air. */
const CLEARANCE = 12;

/**
 * Where a dot on its way is, `share` of the way from one place to the other. One that crosses the
 * line of the page goes level to it from its place in the mass and drops from there into its slot,
 * or the other way about; where words stand beside the line over the pile or under it, it meets
 * the line where they end. Any other goes straight.
 */
export function flightPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
  lineX: number,
  clear: number,
  share: number,
  floor = Infinity,
): { x: number; y: number } {
  const along = (a: typeof from, b: typeof from, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  if ((from.x - lineX) * (to.x - lineX) >= 0) return along(from, to, share);
  const mass = from.x < lineX ? from : to;
  const via = { x: lineX, y: Math.min(floor, Math.max(clear, mass.y)) };
  const first = Math.hypot(via.x - from.x, via.y - from.y);
  const second = Math.hypot(to.x - via.x, to.y - via.y);
  const gone = share * (first + second);
  return gone < first ? along(from, via, gone / first) : along(via, to, (gone - first) / second);
}

/**
 * The places of a group's ads in its grid. An ad that was in the group keeps its own, so that
 * nothing stands elsewhere for no reason; newcomers take the places that are free, and what is
 * still free after them is taken by the ads of the ragged column at the far end.
 */
function places(ads: readonly number[], far: number, before: FieldLayout | null) {
  const slots = new Int32Array(ads.length).fill(-1);
  if (!before) return slots.map((_, k) => k);
  const taken = new Uint8Array(ads.length);
  const beyond: number[] = [];
  const newcomers: number[] = [];
  ads.forEach((i, k) => {
    const was = before.far[i] === far ? before.slot[i]! : -1;
    if (was < 0) newcomers.push(k);
    else if (was < ads.length) {
      slots[k] = was;
      taken[was] = 1;
    } else beyond.push(k);
  });
  beyond.sort((a, b) => before.slot[ads[b]!]! - before.slot[ads[a]!]!);
  let free = 0;
  for (const k of [...newcomers, ...beyond]) {
    while (taken[free]) free++;
    slots[k] = free;
    taken[free] = 1;
  }
  return slots;
}

/**
 * The pile in its new order: who stays keeps the place, a place left empty goes to one from the
 * end, and newcomers follow.
 */
function piled(over: readonly number[], before: readonly number[]) {
  const here = new Set(over);
  const heap = before.slice();
  for (let k = 0; k < heap.length; k++) {
    if (here.has(heap[k]!)) continue;
    while (heap.length > k + 1 && !here.has(heap[heap.length - 1]!)) heap.pop();
    if (heap.length === k + 1) heap.pop();
    else heap[k] = heap.pop()!;
  }
  const were = new Set(heap);
  return { kept: heap, fresh: over.filter((i) => !were.has(i)) };
}

/** A finger may miss a group by this much. */
const REACH = 6;

export function layoutField(
  model: FieldModel,
  frame: Frame,
  boxes: readonly Box[],
  before: FieldLayout | null = null,
): FieldLayout {
  const { dpr } = frame;
  const shape = massShape(frame.mode);
  const rest = restGroups(model);
  // those already over keep their places; newcomers stand under them, and after an add that lost
  // none, as a block of their own until the next change
  const same = before?.of === model;
  const { kept, fresh } = piled(model.over, before?.pile ?? []);
  // newcomers take their places as they stood in the mass, row by row from the top
  if (before) fresh.sort((a, b) => before.y[a]! - before.y[b]! || before.x[b]! - before.x[a]!);
  const heap = same ? before.pile : [...kept, ...fresh];
  const news = same ? before.news : before && kept.length === before.pile.length ? fresh.length : 0;
  let newsTop = 0;

  const x = new Float32Array(model.n).fill(NaN);
  const y = new Float32Array(model.n).fill(NaN);
  const size = new Uint8Array(model.n);
  const far = new Uint8Array(model.n);
  const slot = new Int32Array(model.n).fill(-1);
  const groups: Group[] = [];
  const dotOf = (step: number) => Math.max(2, Math.round(step * DOT * dpr));

  const short = [rest.more, rest.two, rest.one];
  const massBox = boxes.find((box) => box.key === "mass");
  const grid = massGrid(
    short.map((ads) => ads.length),
    model.n - rest.unscored.length,
    shape,
  );
  const step = massBox ? Math.min(massBox.width / grid.cols, massBox.height / grid.rows) : 0;

  const group = (key: GroupKey, ads: number[], left: number, top: number, w: number, h: number) =>
    groups.push({
      key,
      ads,
      left: left - REACH,
      top: top - REACH,
      right: left + w + REACH,
      bottom: top + h + REACH,
    });

  if (massBox && step > 0) {
    const filled = grid.spans.filter((span) => span > 0).length;
    const taken = grid.spans.reduce((sum, span) => sum + span, 0);
    // what is left of the box goes between the groups: the far one starts at its edge
    const between = filled > 1 ? (massBox.width - taken * step) / (filled - 1) : 0;
    // the first stands against the line
    let edge = massBox.left + massBox.width;
    for (const at of [2, 1, 0]) {
      const ads = short[at]!;
      if (!ads.length) continue;
      const own = places(ads, 2 - at, before && before.x.length === model.n ? before : null);
      ads.forEach((i, k) => {
        slot[i] = own[k]!;
        const [column, row] = columnCell(edge, { rows: grid.rows, pitch: step }, own[k]!);
        x[i] = column;
        y[i] = massBox.top + row;
        size[i] = dotOf(step);
        far[i] = 2 - at;
      });
      const width = grid.used[at]! * step;
      group(
        (["more", "two", "one"] as const)[at]!,
        ads,
        edge - width,
        massBox.top,
        width,
        massBox.height,
      );
      edge -= grid.spans[at]! * step + between;
    }
    groups.reverse();
  }

  for (const box of boxes) {
    if (box.key === "over" && heap.length && step > 0) {
      // one step for every number of matches, so that they too keep their size; closer only when
      // the box cannot hold them
      // no larger than ten to a row can be
      const most = Math.min(PILE[frame.mode] * step, box.width / TEN);
      const gap = news ? (frame.newsHeight ?? 0) + NEWS_AIR : 0;
      const old = heap.length - news;
      let cell = most;
      // ten to a row, twice or three times ten where the box has the width for it
      const tens = () =>
        Math.max(1, Math.floor((box.width / cell + TEN_APART) / (TEN + TEN_APART)));
      const widest = () =>
        TEN * Math.min(tens(), Math.max(2, Math.ceil(Math.sqrt(heap.length) / TEN)));
      const cols = () => Math.max(1, Math.min(widest(), Math.floor(box.width / cell)));
      const rowsOf = (n: number) => Math.ceil(n / cols());
      while (cell > most / 100 && (rowsOf(old) + rowsOf(news)) * cell + gap > box.height) {
        cell -= most / 100;
      }
      newsTop = news ? box.top + rowsOf(old) * cell : 0;
      heap.forEach((i, k) => {
        const apart = k >= old;
        const [column, row] = rowCell(apart ? k - old : k, cols());
        x[i] = box.left + (column + Math.floor((column - 0.5) / TEN) * TEN_APART) * cell;
        y[i] = (apart ? newsTop + gap : box.top) + row * cell;
        size[i] = dotOf(cell);
      });
      group("over", model.over, box.left, box.top, box.width, box.height);
    } else if (box.key === "unscored" && rest.unscored.length && step > 0) {
      let own = step;
      const across = () => Math.max(1, Math.floor(box.width / own));
      while (own > 1 && Math.ceil(rest.unscored.length / across()) * own > box.height) own -= 0.25;
      const cols = across();
      rest.unscored.forEach((i, k) => {
        const [column, row] = rowCell(k, cols);
        x[i] = box.left + column * own;
        y[i] = box.top + row * own;
        size[i] = dotOf(own);
      });
      group("unscored", rest.unscored, box.left, box.top, box.width, box.height);
    }
  }
  const pileBox = boxes.find((box) => box.key === "over");
  const clear = pileBox ? pileBox.top + CLEARANCE : 0;
  const floor = (frame.floor ?? Infinity) - CLEARANCE;
  return {
    ...frame,
    x,
    y,
    size,
    far,
    slot,
    step,
    clear,
    floor,
    groups,
    pile: heap,
    news,
    newsTop,
    of: model,
  };
}
