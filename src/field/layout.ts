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
 * The mass, short of the line: one grid for every scored ad, the same pitch and dot in all three
 * groups, which stand side by side from the far edge to the line. Right of the line the matches
 * stand in columns of the same rows, pitch and dot. `aspect` is the box, `gap` the columns left
 * between groups, `min` the columns a group takes at least, which is room for its head.
 */
export const MASS_SHAPE = { aspect: 1.9, gap: 4, min: 9 } as const;

/**
 * On a phone the field is turned: the line lies across, the matches in rows over it, and under it
 * each group is a block of rows as wide as the page, the nearest first. Its dots are this far
 * apart, or a little more, so that the rows end at both edges.
 */
export const ROW_PITCH = 7.4;
/** Up to this many scored ads a phone keeps that pitch; with more, the rows are drawn finer. */
const ROW_ROOM = 3400;
/** The finest pitch of a phone's rows: a dot of four and a half pixels. */
export const ROW_PITCH_MIN = 5.75;
/** The pitch of a phone's rows for `scored` ads: finer the more there are, so that the nearest
 * groups keep to the first screen. */
export const rowPitch = (scored: number) =>
  Math.max(ROW_PITCH_MIN, ROW_PITCH * Math.min(1, Math.sqrt(ROW_ROOM / Math.max(1, scored))));
/** The groups short of the line, the nearest first. */
export const BLOCKS = ["one", "two", "more"] as const;
export type BlockKey = (typeof BLOCKS)[number];
/**
 * A match is two cells by two of the same grid, so that both sides of the line share one grid: a
 * dot twice as wide, where there is room for the matches and the offer as such; else one cell.
 */
export const MATCH_CELLS = 2;
/** The cells kept free right of the line: seven columns of large matches. */
export const MATCH_COLUMNS = 14;
/** The rows of cells a phone keeps over the line, so that most changes move nothing under it. */
export const MATCH_ROWS = 4;
/** Over this many rows of large matches, a phone takes the small. */
const PHONE_LARGE_ROWS = 8;
/** The air between the line and the matches beside it, in pixels. */
export const LINE_AIR = 8;

/**
 * Size follows distance, all on the one grid of cell `step`: a match is two cells wide, an ad one
 * or two skills away one, and one further off (or without a score) two thirds of one.
 */
export const FAR = 2 / 3;
/** How much of all the scored ads' cells the grid is made for, the far ones being small. */
const ROOM = 0.65;

/**
 * The mass in grid units, for groups of `counts` ads, far to near, of `total` scored ads in all:
 * as few rows as make room for them, so that the pitch is one in every state, and more only where
 * a split of them would not fit. The far group has half as many rows again. `used` is each group's
 * columns of dots and `spans` the columns it takes: the same gap, `between`, lies before each but
 * the first, and a group of a few ads takes more only where its head needs the room.
 */
export function massGrid(
  counts: readonly number[],
  total: number,
  { aspect, gap, min }: { aspect: number; gap: number; min: number },
) {
  const columns = (rows: number) => {
    const farRows = Math.floor(rows / FAR);
    return counts.map((n, k) =>
      n === 0 ? 0 : k === 0 ? (Math.ceil(n / farRows) * rows) / farRows : Math.ceil(n / rows),
    );
  };
  // two cells to a group at least, to tell it from the next
  const beside = 2 * counts.length;
  let rows = 1;
  let cols = Math.floor(aspect);
  let used = columns(rows);
  const shortOf = (need: number) => cols < need + beside;
  while (
    shortOf(Math.ceil((total * ROOM) / rows)) ||
    shortOf(used.reduce((sum, width) => sum + width, 0) - counts.length)
  ) {
    rows++;
    cols = Math.floor(rows * aspect);
    used = columns(rows);
  }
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

/** The share of a grid step a dot fills. */
const DOT = 0.78;

/** A block's own grid: from dot to dot, how many to a column (or row), and the diameter. */
export type Grain = { pitch: number; lines: number; dot: number };

const dotOf = (pitch: number, dpr: number) =>
  pitch > 0 ? Math.max(2, Math.round(pitch * DOT * dpr)) : 0;

/** The pitch of the ads without a score, in cells. */
export const UNSCORED_PITCH = 1 / 2;
/** The least pitch of those, in CSS pixels. */
const FINEST = 10 / 3;

/** The grid of a block, on the mass's grid of `lines` cells of `step`. */
export function grainOf(
  key: BlockKey | "unscored",
  step: number,
  lines: number,
  dpr: number,
): Grain {
  // those without a score stand smallest: a quiet strip, and still one dot for each
  const scale = key === "unscored" ? UNSCORED_PITCH : key === "more" ? FAR : 1;
  // those without a score no finer than can be seen as one dot each
  const finest = key === "unscored" ? Math.floor((step * lines) / FINEST) : Infinity;
  const along = Math.min(Math.floor(lines / scale), finest);
  const pitch = along ? (step * lines) / along : 0;
  return { pitch, lines: along, dot: dotOf(pitch, dpr) };
}

export type GroupKey = "over" | BlockKey | "unscored";

export type BoxKey = "mass" | GroupKey;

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
  /** The ads the skill on offer would move: rings, first in their groups. */
  offered?: readonly number[];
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

export type Point = { x: number; y: number };

export type FieldLayout = Frame & {
  /** Dot centres in CSS pixels, and diameters in device pixels. */
  x: Float32Array;
  y: Float32Array;
  size: Uint8Array;
  /** The grid step in CSS pixels, and the diameter of every dot in device pixels. */
  step: number;
  dot: number;
  /** Rows to a column beside the line, or on a phone columns to a row. */
  lines: number;
  /** The same for each block short of the line and for the ads without a score. */
  grain: Record<BlockKey | "unscored", Grain>;
  /** The same for the matches, whose dots may be larger. */
  mate: Mate;
  /** Where each block short of the line begins, and how many ads it holds. */
  blocks: Record<BlockKey, Point & { n: number }>;
  /** Where the matches begin: at the line, or on a phone just over it. */
  match: Point;
  groups: Group[];
  /** The ads over the line in the order of their places. */
  pile: number[];
  /** Each block's ads in the order of their places: those on offer stand by the line. */
  order: Record<BlockKey, readonly number[]>;
  /** The ads drawn as rings. */
  ringed: ReadonlySet<number>;
  /** The model this was laid out for. */
  of: FieldModel;
};

/** The place of the `k`th dot of a block, counted from the line. */
export function blockSlot(layout: FieldLayout, block: Point, k: number, key: BlockKey): Point {
  const { mode } = layout;
  const { pitch: step, lines } = layout.grain[key];
  // before the first place: a whole row (or column) further towards the line, never a dot outside one
  const back = k < 0 ? Math.floor(k / lines) : 0;
  if (back) {
    const at = blockSlot(layout, block, k - back * lines, key);
    return mode === "phone"
      ? { x: at.x, y: at.y + back * step }
      : { x: at.x - back * step, y: at.y };
  }
  if (mode === "phone") {
    const [x, y] = rowCell(k, lines);
    return { x: block.x + x * step, y: block.y + y * step };
  }
  const [x, y] = columnCell(block.x, { rows: lines, pitch: step }, k);
  return { x, y: block.y + y };
}

/** The grid of the matches: cells to a side of one, rows (or columns) of them, pitch and dot. */
export type Mate = { cells: number; lines: number; pitch: number; dot: number };

/** The grid for `need` matches and rings beside (on a phone over) a mass of `lines` and `step`. */
export function mateOf(mode: Mode, lines: number, step: number, dot: number, need: number): Mate {
  const large = Math.floor(lines / MATCH_CELLS);
  const along = mode === "phone" ? PHONE_LARGE_ROWS : MATCH_COLUMNS / MATCH_CELLS;
  const cells = large > 0 && need <= large * along ? MATCH_CELLS : 1;
  return {
    cells,
    lines: cells === 1 ? lines : large,
    pitch: step * cells,
    dot: Math.min(255, dot * cells),
  };
}

/** The place of the `k`th match: the columns, or rows, fill from the line outwards. */
export function matchSlot(layout: FieldLayout, k: number): Point {
  const { mode, match } = layout;
  const { pitch: step, lines } = layout.mate;
  if (mode === "phone") {
    const [x, y] = rowCell(k, lines);
    return { x: match.x + x * step, y: match.y - y * step };
  }
  return {
    x: match.x + (Math.floor(k / lines) + 0.5) * step,
    y: match.y + ((k % lines) + 0.5) * step,
  };
}

/**
 * For ads that cross, in the order they take the places past the line from the `stay`th on: the
 * place each leaves in its own block. Each sets out in the lane of where it is going, the nearest of
 * that lane first, so that it flies level.
 */
export function laneSources(
  blocks: readonly BlockKey[],
  stay: number,
  lines: number,
  mate: Mate,
  grain: Record<BlockKey, Grain>,
) {
  const taken = { one: new Map(), two: new Map(), more: new Map() } as Record<
    BlockKey,
    Map<number, number>
  >;
  return blocks.map((block, n) => {
    const lane = (stay + n) % mate.lines;
    const nth = taken[block].get(lane) ?? 0;
    taken[block].set(lane, nth + 1);
    // the rows of the block's own grid that lie within half a cell of the match's row: its two
    // (or more) neighbours in the mass, or the one in the middle of smaller ones. A match takes
    // them column by column
    const own = grain[block].lines;
    const per = own / lines;
    const mid = (lane + 0.5) * mate.cells;
    const rows: number[] = [];
    for (let r = Math.floor((mid - 0.5) * per); r < Math.ceil((mid + 0.5) * per); r++) {
      if (r >= 0 && r < own && Math.abs((r + 0.5) / per - mid) <= 0.5 + 1e-9) rows.push(r);
    }
    // a match larger than one cell may have no row that near on the finer grid: the nearest
    if (rows.length === 0) rows.push(Math.min(own - 1, Math.floor(mid * per)));
    return Math.floor(nth / rows.length) * own + rows[nth % rows.length]!;
  });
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
  return [...heap, ...over.filter((i) => !were.has(i))];
}

/** The grid step and the rows to a column, or columns to a row, from the boxes. */
function gridOf(model: FieldModel, mode: Mode, boxes: readonly Box[]) {
  const rest = restGroups(model);
  if (mode === "phone") {
    const block = boxes.find((box) => box.key !== "mass");
    const scored = model.n - rest.unscored.length;
    const lines = block ? Math.floor(block.width / rowPitch(scored)) : 0;
    return { step: block ? block.width / lines : 0, lines };
  }
  const mass = boxes.find((box) => box.key === "mass");
  if (!mass) return { step: 0, lines: 0 };
  const grid = massGrid(
    [rest.more.length, rest.two.length, rest.one.length],
    model.n - rest.unscored.length,
    MASS_SHAPE,
  );
  return { step: Math.min(mass.width / grid.cols, mass.height / grid.rows), lines: grid.rows };
}

/**
 * The places kept for the next step's matches, so that taking it changes no size. A phone has the
 * rows for them; the seven columns of a wide screen hold what is there, and more are drawn smaller.
 */
const reserved = (frame: Frame) => (frame.mode === "phone" ? (frame.reserve ?? 0) : 0);

/**
 * The sizes that follow from what the boxes hold: beside the line the width of the matches'
 * columns, on a phone the heights of the rows. From the boxes' widths only, so that setting them
 * changes nothing this is worked out from.
 */
export function blockSizes(model: FieldModel, frame: Frame, boxes: readonly Box[]) {
  const sizes: Partial<Record<GroupKey | "slack" | "match", number>> = {};
  const { step, lines } = gridOf(model, frame.mode, boxes);
  if (step <= 0) return sizes;
  const rest = restGroups(model);
  const matches = model.over.length + reserved(frame);
  const mate = mateOf(frame.mode, lines, step, 1, matches);
  const across = Math.ceil(matches / mate.lines);
  if (frame.mode !== "phone") {
    sizes.match = Math.max(MATCH_COLUMNS, across * mate.cells) * step + 2 * LINE_AIR;
  }
  // whole pixels, so that nothing under the field moves by a part of one
  let held = 0;
  for (const box of boxes) {
    if (box.key === "mass") continue;
    if (box.key === "over") {
      sizes.over = Math.ceil(Math.max(MATCH_ROWS, across * mate.cells) * step);
      held += sizes.over;
      continue;
    }
    const grain = grainOf(box.key, step, lines, frame.dpr);
    const cols = Math.floor(box.width / grain.pitch);
    const rows = Math.ceil(rest[box.key].length / (frame.mode === "phone" ? grain.lines : cols));
    sizes[box.key] = Math.ceil(rows * grain.pitch);
    if (box.key !== "unscored") held += sizes[box.key]!;
  }
  // on a phone what follows the field keeps its place while the band and the blocks together take
  // no more than the grid is made for, under a band of large matches
  if (frame.mode === "phone" && sizes.more !== undefined) {
    const scored = model.n - rest.unscored.length;
    const usual = (scored * ROOM) / lines + PHONE_LARGE_ROWS * MATCH_CELLS;
    sizes.slack = Math.max(0, Math.ceil(usual * step) - held);
  }
  return sizes;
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
  const { step, lines } = gridOf(model, mode, boxes);
  const dot = dotOf(step, dpr);
  const pile = before?.of === model ? before.pile : piled(model.over, before?.pile ?? []);
  const mate = mateOf(mode, lines, step, dot, model.over.length + reserved(frame));
  const grain = {
    one: grainOf("one", step, lines, dpr),
    two: grainOf("two", step, lines, dpr),
    more: grainOf("more", step, lines, dpr),
    unscored: grainOf("unscored", step, lines, dpr),
  };
  const ringed = new Set(frame.offered);
  // the ads on offer come first in their block: packed against the line, without a hole
  const first = (ads: number[]) =>
    ringed.size ? [...ads.filter((i) => ringed.has(i)), ...ads.filter((i) => !ringed.has(i))] : ads;
  const order = { one: first(rest.one), two: first(rest.two), more: first(rest.more) };
  const layout: FieldLayout = {
    ...frame,
    x: new Float32Array(model.n).fill(NaN),
    y: new Float32Array(model.n).fill(NaN),
    size: new Uint8Array(model.n),
    step,
    dot,
    lines,
    grain,
    mate,
    blocks: { one: { x: 0, y: 0, n: 0 }, two: { x: 0, y: 0, n: 0 }, more: { x: 0, y: 0, n: 0 } },
    match: { x: 0, y: 0 },
    groups: [],
    pile,
    order,
    ringed,
    of: model,
  };
  if (step <= 0) return layout;
  const box = (key: BoxKey) => boxes.find((other) => other.key === key);
  const put = (i: number, at: Point, size = dot) => {
    layout.x[i] = at.x;
    layout.y[i] = at.y;
    layout.size[i] = size;
  };
  const group = (key: GroupKey, ads: number[], left: number, top: number, w: number, h: number) => {
    if (!ads.length) return;
    layout.groups.push({
      key,
      ads,
      left: left - REACH,
      top: top - REACH,
      right: left + w + REACH,
      bottom: top + h + REACH,
    });
  };
  const fill = (key: BlockKey) => {
    const block = layout.blocks[key];
    order[key].forEach((i, k) => put(i, blockSlot(layout, block, k, key), grain[key].dot));
  };

  const mass = box("mass");
  if (mode === "phone") {
    for (const key of BLOCKS) {
      const at = box(key);
      if (!at) continue;
      layout.blocks[key] = { x: at.left, y: at.top, n: rest[key].length };
      fill(key);
      group(key, order[key], at.left, at.top, at.width, at.height);
    }
  } else if (mass) {
    const counts = [rest.more.length, rest.two.length, rest.one.length];
    const grid = massGrid(counts, model.n - rest.unscored.length, MASS_SHAPE);
    const filled = grid.spans.filter((span) => span > 0).length;
    const taken = grid.spans.reduce((sum, span) => sum + span, 0);
    // what is left of the box goes between the groups: the far one starts at its edge
    const between = filled > 1 ? (mass.width - taken * step) / (filled - 1) : 0;
    // the first stands against the line
    let edge = mass.left + mass.width;
    for (const [k, key] of BLOCKS.entries()) {
      const at = 2 - k;
      layout.blocks[key] = { x: edge, y: mass.top, n: rest[key].length };
      if (!rest[key].length) continue;
      fill(key);
      const width = grid.used[at]! * step;
      group(key, order[key], edge - width, mass.top, width, mass.height);
      edge -= grid.spans[at]! * step + between;
    }
  }

  const far = box("unscored");
  if (far) {
    const { pitch, dot: size } = grain.unscored;
    const cols = Math.floor(far.width / pitch);
    rest.unscored.forEach((i, k) => {
      const [x, y] = rowCell(k, cols);
      put(i, { x: far.left + x * pitch, y: far.top + y * pitch }, size);
    });
    group("unscored", rest.unscored, far.left, far.top, far.width, far.height);
  }

  const over = box("over");
  if (mode === "phone" ? over : mass) {
    layout.match =
      mode === "phone"
        ? // large matches stay as far over the line as at the full pitch, however fine the rows:
          // that air is what the words and the button under the line are pressed by
          {
            x: over!.left,
            y: over!.top + over!.height - (mate.cells > 1 ? ROW_PITCH - mate.pitch / 2 : 0),
          }
        : { x: frame.lineX + LINE_AIR, y: mass!.top };
    pile.forEach((i, k) => {
      put(i, matchSlot(layout, k), mate.dot);
    });
    if (mode === "phone") {
      group("over", model.over, over!.left, over!.top, over!.width, over!.height);
    } else {
      const across = Math.max(1, Math.ceil(pile.length / mate.lines)) * mate.pitch;
      group("over", model.over, frame.lineX, mass!.top, across + LINE_AIR, mass!.height);
    }
  }
  return layout;
}
