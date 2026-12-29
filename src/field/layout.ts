/**
 * Where every dot goes. The page lays out in normal flow, with an empty box for the mass, one for
 * the pile and one for the ads without a score; the boxes are measured and filled here, with the
 * same geometry as the picture of a report (@/lib/dot-grid). So no dot can land on words.
 */
import { columnCell, rowCell } from "../lib/dot-grid";
import { restGroups, type FieldModel } from "./model";

export const WIDE_FROM = 1180;
/** Under this the groups do not fit side by side with dots that can be told apart. */
export const TABLET_FROM = 1024;

export type Mode = "phone" | "tablet" | "wide";

/**
 * The mass, short of the line: one grid for every ad, the same pitch and dot in all three groups,
 * which stand side by side from the far edge to the line. Nearness is told by tone and place only.
 * `aspect` is the box, `gap` the columns left between groups, `min` the columns a group takes at
 * least, which is room for its head.
 */
export const MASS_SHAPE = { aspect: 2.2, gap: 4, min: 9 } as const;

/**
 * On a phone the field is turned: the line lies across, and under it each group is a block of rows
 * as wide as the page, the nearest first. Its dots are this far apart, or a little more, so that
 * the rows end at both edges.
 */
export const ROW_PITCH = 7.4;
/** The groups of a phone's blocks, from the line downwards; those without a score come last. */
export const BLOCKS = ["one", "two", "more", "unscored"] as const;
/**
 * The share of a phone's row, from its right end, where the ads about to cross stand: the words
 * over the block are on the left, and the stream passes beside them.
 */
export const GATE_SHARE = 0.55;

/**
 * The mass in grid units, for groups of `counts` ads, far to near: as few rows as hold `total`,
 * which is every ad, so that the pitch is one in every state. `used` is each group's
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
  // room for each group's part column, the gaps, and the head of the nearest group, which may
  // hold only a few ads
  while (cols < Math.ceil(total / rows) + counts.length + (gap * (counts.length - 1)) / 2 + min) {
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
const PILE = { phone: 1.55, tablet: 1.6, wide: 1.75 };
/** The air after each ten of a wider pile, in cells. */
const TEN_APART = 0.6;
/** A pile is so many to a row, or so many tens of them when it is large: a block to be counted. */
const TEN = 10;
/** Beside the mass the pile is at most this much of its height. */
const PILE_CAP = 0.75;
/**
 * On a phone the pile's box is as high as its rows, between these: what the number beside it takes
 * anyway, so that most changes move nothing under the line, and no more than the dots shrink to.
 */
export const PHONE_PILE = { least: 60, most: 96 } as const;

/** The share of a grid step a dot fills. */
const DOT = 0.78;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored";

export type BoxKey = "mass" | (typeof BLOCKS)[number] | "over" | "unscored";

/** A measured box, in CSS pixels from the top left of the field. */
export type Box = { key: BoxKey; left: number; top: number; width: number; height: number };

export type Frame = {
  width: number;
  height: number;
  /** Where the line stands upright: its place from the left. */
  lineX: number;
  /** Where it lies across, on a phone: its place from the top. */
  lineY?: number;
  dpr: number;
  mode: Mode;
  /** The top of the words under the pile, where some stand past the line. */
  floor?: number;
  /** How many ads the skill on offer would add to the pile: drawn as rings in their places. */
  ghost?: number;
  /** As many as the largest offer would: room is made for them, so that none moves the page. */
  reserve?: number;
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
  /**
   * Where the group nearest the line begins: its end at the line, or on a phone its top left
   * corner; `n` rows to a column, or columns to a row.
   */
  near: { x: number; y: number; n: number } | null;
  /** Between these, right of the line, there are no words: where a flight may cross. */
  clear: number;
  floor?: number;
  groups: Group[];
  /** The ads over the line in the order they are piled. */
  pile: number[];
  /** Where the ads on offer would land, and how large each would be. */
  rings: { x: number; y: number }[];
  ringSize: number;
  /** The model this was laid out for. */
  of: FieldModel;
};

/** Under the words by this much: a dot's radius and a little air. */
const CLEARANCE = 12;

/** How far under its way to the pile a flight beside the line bulges, to be seen from the side. */
export const BULGE = 70;

/**
 * Beside a line that stands: level to the line, then an open arc through the free ground under the
 * pile, and up into its slot from below. Never over the words above the pile (`clear`) or below
 * it (`floor`).
 */
function arc(
  mass: { x: number; y: number },
  pile: { x: number; y: number },
  lineX: number,
  clear: number,
  floor: number,
  share: number,
) {
  const via = { x: lineX, y: Math.min(floor, Math.max(clear, mass.y)) };
  const low = Math.min(floor, Math.max(via.y, pile.y + BULGE));
  const one = { x: lineX + Math.max(2 * BULGE, (pile.x - lineX) * 0.8), y: low };
  const two = { x: pile.x + BULGE, y: low };
  const apart = (a: typeof via, b: typeof via) => Math.hypot(b.x - a.x, b.y - a.y);
  const first = apart(mass, via);
  // about the length of the curve: between its chord and the way round its handles
  const second = (apart(via, pile) + apart(via, one) + apart(one, two) + apart(two, pile)) / 2;
  const gone = share * (first + second);
  if (gone < first) {
    const t = gone / first;
    return { x: mass.x + (via.x - mass.x) * t, y: mass.y + (via.y - mass.y) * t };
  }
  const t = (gone - first) / second;
  const u = 1 - t;
  const bend = (a: number, b: number, c: number, d: number) =>
    u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return { x: bend(via.x, one.x, two.x, pile.x), y: bend(via.y, one.y, two.y, pile.y) };
}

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
  lineY?: number,
): { x: number; y: number } {
  const along = (a: typeof from, b: typeof from, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const straight =
    lineY === undefined
      ? (from.x - lineX) * (to.x - lineX) >= 0
      : (from.y - lineY) * (to.y - lineY) >= 0;
  if (straight) return along(from, to, share);
  if (lineY === undefined) {
    const back = from.x > lineX;
    const [mass, pile] = back ? [to, from] : [from, to];
    return arc(mass, pile, lineX, clear, floor, back ? 1 - share : share);
  }
  // where the line lies across, straight up to it beside the words under it, or down from it
  const via = { x: (from.y > lineY ? from : to).x, y: lineY };
  const first = Math.hypot(via.x - from.x, via.y - from.y);
  const second = Math.hypot(to.x - via.x, to.y - via.y);
  const gone = share * (first + second);
  return gone < first ? along(from, via, gone / first) : along(via, to, (gone - first) / second);
}

/** Beside the line, the rows of those about to cross, unless they are many. */
const GATE_ROWS = 6;

/**
 * Where `count` ads stand before they cross the line, or once they have come back: in the columns
 * of the nearest group that are against the line, or on a phone at the right of its top rows. `dx`
 * and `dy` are how far what stood there gives way.
 */
export function gate(layout: FieldLayout, count: number) {
  const { near, step, mode } = layout;
  const places: { x: number; y: number }[] = [];
  if (!near || count === 0) return { places, dx: 0, dy: 0 };
  // beside the line a low block, at the height the arc leaves from, so that they cross side by
  // side with the free ground; on a phone rows
  const high = Math.min(near.n, Math.max(GATE_ROWS, Math.ceil(count / 8)));
  const low = Math.round((layout.clear + BULGE - near.y) / step);
  const first = Math.min(near.n - high, Math.max(0, low));
  const across = mode === "phone" ? Math.max(1, Math.floor(near.n * GATE_SHARE)) : high;
  for (let k = 0; k < count; k++) {
    if (mode === "phone") {
      places.push({
        x: near.x + (near.n - (k % across) - 0.5) * step,
        y: near.y + (Math.floor(k / across) + 0.5) * step,
      });
    } else {
      const [x, row] = columnCell(near.x, { rows: high, pitch: step }, k);
      places.push({ x, y: near.y + first * step + row });
    }
  }
  const gap = Math.ceil(count / across) * step;
  return { places, dx: mode === "phone" ? 0 : -gap, dy: mode === "phone" ? gap : 0 };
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

/** The pile's grid: ten to a row, or more tens where the box has the width, in cells of `cell`. */
function pileGrid(count: number, width: number, cell: number) {
  const tens = Math.max(1, Math.floor((width / cell + TEN_APART) / (TEN + TEN_APART)));
  const widest = TEN * Math.min(tens, Math.max(2, Math.ceil(Math.sqrt(count) / TEN)));
  const cols = Math.max(1, Math.min(widest, Math.floor(width / cell)));
  return { cols, rows: Math.ceil(count / cols) };
}

/** A dot's cell in a pile of `count` in a box no higher than `cap`. */
function pileCell(count: number, width: number, cap: number, mode: Mode, step: number) {
  // no larger than ten to a row can be, or two tens on a phone
  const most = Math.min(PILE[mode] * step, width / (mode === "phone" ? 2 * TEN + TEN_APART : TEN));
  let cell = most;
  while (cell > most / 100 && pileGrid(count, width, cell).rows * cell > cap) cell -= most / 100;
  return cell;
}

/** The grid step, from the boxes: of a phone's blocks, or of the mass beside the line. */
function stepOf(model: FieldModel, mode: Mode, boxes: readonly Box[]) {
  const rest = restGroups(model);
  if (mode === "phone") {
    const block = boxes.find((box) => (BLOCKS as readonly string[]).includes(box.key));
    return block ? block.width / Math.floor(block.width / ROW_PITCH) : 0;
  }
  const mass = boxes.find((box) => box.key === "mass");
  if (!mass) return 0;
  const grid = massGrid(
    [rest.unscored.length, rest.more.length, rest.two.length, rest.one.length],
    model.n,
    MASS_SHAPE,
  );
  return Math.min(mass.width / grid.cols, mass.height / grid.rows);
}

/**
 * How high the boxes are whose height follows from what they hold: a phone's three blocks, and
 * beside the mass the pile with room for the largest offer. From the boxes' widths only, so that
 * setting them changes nothing this is worked out from.
 */
export function blockHeights(model: FieldModel, frame: Frame, boxes: readonly Box[]) {
  const heights: Partial<Record<BoxKey | "slack", number>> = {};
  const step = stepOf(model, frame.mode, boxes);
  if (step <= 0) return heights;
  const rest = restGroups(model);
  for (const box of boxes) {
    if (frame.mode === "phone" && (BLOCKS as readonly string[]).includes(box.key)) {
      const key = box.key as (typeof BLOCKS)[number];
      const cols = Math.floor(box.width / ROW_PITCH);
      const rows = Math.ceil(rest[key].length / cols);
      heights[key] = rows * step;
      // no split of the ads over the blocks needs more rows than all of them in a row each, and
      // one part row for every block but one: the rows this split spares are kept under the last
      heights.slack ??= (Math.ceil(model.n / cols) + BLOCKS.length - 1) * step;
      heights.slack -= rows * step;
    } else if (box.key === "over") {
      const count = model.over.length + (frame.reserve ?? 0);
      const mass = boxes.find((other) => other.key === "mass");
      const cap = frame.mode === "phone" ? PHONE_PILE.most : mass!.height * PILE_CAP;
      const cell = pileCell(count, box.width, cap, frame.mode, step);
      const high = pileGrid(count, box.width, cell).rows * cell;
      heights.over = frame.mode === "phone" ? Math.max(PHONE_PILE.least, high) : high;
    }
  }
  return heights;
}

/** A finger may miss a group by this much. */
const REACH = 6;

export function layoutField(
  model: FieldModel,
  frame: Frame,
  boxes: readonly Box[],
  before: FieldLayout | null = null,
): FieldLayout {
  const { dpr, mode } = frame;
  const rest = restGroups(model);
  // those already over keep their places; newcomers take the next, which the rings showed
  const same = before?.of === model;
  const { kept, fresh } = piled(model.over, before?.pile ?? []);
  // newcomers take their places as they stood in the mass, row by row from the top
  if (before) fresh.sort((a, b) => before.y[a]! - before.y[b]! || before.x[b]! - before.x[a]!);
  const heap = same ? before.pile : [...kept, ...fresh];

  const x = new Float32Array(model.n).fill(NaN);
  const y = new Float32Array(model.n).fill(NaN);
  const size = new Uint8Array(model.n);
  const far = new Uint8Array(model.n);
  const slot = new Int32Array(model.n).fill(-1);
  const rings: { x: number; y: number }[] = [];
  let ringSize = 0;
  const groups: Group[] = [];
  const dotOf = (step: number) => Math.max(2, Math.round(step * DOT * dpr));

  /** The groups short of the line, far to near. */
  const short = [rest.unscored, rest.more, rest.two, rest.one];
  const step = stepOf(model, mode, boxes);
  let near: FieldLayout["near"] = null;
  const known = before && before.x.length === model.n ? before : null;

  const group = (key: GroupKey, ads: number[], left: number, top: number, w: number, h: number) =>
    groups.push({
      key,
      ads,
      left: left - REACH,
      top: top - REACH,
      right: left + w + REACH,
      bottom: top + h + REACH,
    });
  const put = (i: number, at: number, left: number, top: number) => {
    slot[i] = at;
    x[i] = left;
    y[i] = top;
    size[i] = dotOf(step);
  };

  const massBox = boxes.find((box) => box.key === "mass");
  if (mode === "phone") {
    for (const box of boxes) {
      const at = (BLOCKS as readonly string[]).indexOf(box.key);
      const ads = at < 0 ? [] : short[3 - at]!;
      if (!ads.length || step <= 0) continue;
      const cols = Math.floor(box.width / ROW_PITCH);
      const own = places(ads, at, known);
      ads.forEach((i, k) => {
        const [column, row] = rowCell(own[k]!, cols);
        put(i, own[k]!, box.left + column * step, box.top + row * step);
        far[i] = at;
      });
      // the first block there is stands against the line
      if (!near || box.top < near.y) near = { x: box.left, y: box.top, n: cols };
      group(box.key as GroupKey, ads, box.left, box.top, box.width, box.height);
    }
  } else if (massBox && step > 0) {
    const grid = massGrid(
      short.map((ads) => ads.length),
      model.n,
      MASS_SHAPE,
    );
    const filled = grid.spans.filter((span) => span > 0).length;
    const taken = grid.spans.reduce((sum, span) => sum + span, 0);
    // what is left of the box goes between the groups: the far one starts at its edge
    const between = filled > 1 ? (massBox.width - taken * step) / (filled - 1) : 0;
    // the first stands against the line
    let edge = massBox.left + massBox.width;
    near = { x: edge, y: massBox.top, n: grid.rows };
    for (const at of [3, 2, 1, 0]) {
      const ads = short[at]!;
      if (!ads.length) continue;
      const own = places(ads, 3 - at, known);
      ads.forEach((i, k) => {
        const [column, row] = columnCell(edge, { rows: grid.rows, pitch: step }, own[k]!);
        put(i, own[k]!, column, massBox.top + row);
        far[i] = 3 - at;
      });
      const width = grid.used[at]! * step;
      group(
        (["unscored", "more", "two", "one"] as const)[at]!,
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
    if (box.key === "over" && step > 0) {
      // one step for every number of matches, so that they too keep their size; closer only when
      // the box cannot hold them
      const count = heap.length + Math.max(frame.reserve ?? 0, frame.ghost ?? 0);
      const cap = mode === "phone" ? PHONE_PILE.most : (massBox?.height ?? box.height) * PILE_CAP;
      const cell = pileCell(count, box.width, cap, mode, step);
      const { cols } = pileGrid(count, box.width, cell);
      // on whole device pixels, so that small dots keep a pixel of ground between them
      const half = (dotOf(cell) % 2) / 2;
      const crisp = (at: number) => (Math.round(at * dpr - half) + half) / dpr;
      const place = (k: number) => {
        const [column, row] = rowCell(k, cols);
        return {
          x: crisp(box.left + (column + Math.floor((column - 0.5) / TEN) * TEN_APART) * cell),
          y: crisp(box.top + row * cell),
        };
      };
      heap.forEach((i, k) => {
        const at = place(k);
        x[i] = at.x;
        y[i] = at.y;
        size[i] = dotOf(cell);
      });
      for (let k = 0; k < (frame.ghost ?? 0); k++) rings.push(place(heap.length + k));
      ringSize = dotOf(cell);
      if (heap.length) group("over", model.over, box.left, box.top, box.width, box.height);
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
    near,
    clear,
    floor,
    groups,
    pile: heap,
    rings,
    ringSize,
    of: model,
  };
}
