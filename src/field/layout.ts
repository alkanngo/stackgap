/**
 * Where every dot goes. The page lays out in normal flow, with an empty box for the mass, one for
 * the pile and one for the ads without a score; the boxes are measured and filled here, with the
 * same geometry as the picture of a report (@/lib/dot-grid). So no dot can land on words.
 */
import { columnCell, mass, rowCell } from "../lib/dot-grid";
import { restGroups, type FieldModel } from "./model";

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

export type Mode = "phone" | "tablet" | "wide";

/**
 * The box of the mass, short of the line: how wide for its height, how far apart the dots of the
 * three groups stand against each other, far to near, and how high it is in far pitches. Nearer is
 * larger. The height is fixed, so that a dot of a group has one size in every state: it is what the
 * fullest state needs, that of no skills at all, with a little to spare.
 */
export const MASS_SHAPES = {
  phone: { aspect: 0.95, gap: 3, scale: [1, 1.5, 2.3], height: 94 },
  wide: { aspect: 2.35, gap: 2, scale: [1, 1.43, 2], height: 55 },
} as const;

export const massShape = (mode: Mode) => MASS_SHAPES[mode === "phone" ? "phone" : "wide"];

/** The step of the pile, in CSS pixels, while its box holds it. */
const PILE_STEP = { phone: 10, tablet: 15, wide: 20 };
const NEARER = 1.15;
/** Air between their label and the newcomers under it. */
const NEWS_AIR = 6;

/** The share of a grid step a dot fills. */
const DOT = 0.74;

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
  /** The grid step of the farthest group, in CSS pixels. */
  step: number;
  /** Below this, right of the line, there are no words: where a flight may cross. */
  clear: number;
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
 * Where a dot on its way is, `share` of the way from one place to the other. A straight line,
 * unless that would cross the line of the page among the words beside it: then the dot goes to
 * where the words end, on the near side of the line, and settles from there.
 */
export function flightPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
  lineX: number,
  clear: number,
  share: number,
): { x: number; y: number } {
  const along = (a: typeof from, b: typeof from, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const crosses = (from.x - lineX) * (to.x - lineX) < 0;
  const at = crosses ? along(from, to, (lineX - from.x) / (to.x - from.x)).y : clear;
  if (at >= clear) return along(from, to, share);
  const via = { x: lineX, y: clear };
  const first = Math.hypot(via.x - from.x, via.y - from.y);
  const second = Math.hypot(to.x - via.x, to.y - via.y);
  const gone = share * (first + second);
  return gone < first ? along(from, via, gone / first) : along(via, to, (gone - first) / second);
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
  const over = new Set(model.over);
  const same = before?.of === model;
  const kept = before?.pile.filter((i) => over.has(i)) ?? [];
  const were = new Set(kept);
  const fresh = model.over.filter((i) => !were.has(i));
  const heap = same ? before.pile : [...kept, ...fresh];
  const news = same ? before.news : before && kept.length === before.pile.length ? fresh.length : 0;
  let newsTop = 0;

  const x = new Float32Array(model.n).fill(NaN);
  const y = new Float32Array(model.n).fill(NaN);
  const size = new Uint8Array(model.n);
  const far = new Uint8Array(model.n);
  const groups: Group[] = [];
  const dotOf = (step: number) => Math.max(2, Math.round(step * DOT * dpr));

  const short = [rest.more, rest.two, rest.one];
  const grid = mass(
    short.map((ads) => ads.length),
    shape,
    true,
  );
  // CSS pixels to one unit of that grid
  const massBox = boxes.find((box) => box.key === "mass");
  const step = massBox ? Math.min(massBox.width / grid.width, massBox.height / grid.height) : 0;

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
    // the grid stands against the line
    const origin = massBox.left + massBox.width - grid.width * step;
    grid.blocks.forEach((block, at) => {
      const ads = short[at]!;
      if (block.right === undefined) return;
      const dot = dotOf(block.pitch * step);
      ads.forEach((i, k) => {
        const [column, row] = columnCell(block.right!, block, k);
        x[i] = origin + column * step;
        y[i] = massBox.top + row * step;
        size[i] = dot;
        far[i] = 2 - at;
      });
      group(
        (["more", "two", "one"] as const)[at]!,
        ads,
        origin + (block.right - block.cols * block.pitch) * step,
        massBox.top,
        block.cols * block.pitch * step,
        massBox.height,
      );
    });
  }

  for (const box of boxes) {
    if (box.key === "over" && heap.length && step > 0) {
      // one step for every number of matches, so that they too keep their size; closer only when
      // the box cannot hold them
      const most = Math.max(PILE_STEP[frame.mode], NEARER * grid.blocks[2]!.pitch * step);
      const gap = news ? (frame.newsHeight ?? 0) + NEWS_AIR : 0;
      const old = heap.length - news;
      let cell = most;
      const cols = () => Math.max(1, Math.floor(box.width / cell));
      const rowsOf = (n: number) => Math.ceil(n / cols());
      while (cell > most / 100 && (rowsOf(old) + rowsOf(news)) * cell + gap > box.height) {
        cell -= most / 100;
      }
      newsTop = news ? box.top + rowsOf(old) * cell : 0;
      heap.forEach((i, k) => {
        const apart = k >= old;
        const [column, row] = rowCell(apart ? k - old : k, cols());
        x[i] = box.left + column * cell;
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
  return { ...frame, x, y, size, far, step, clear, groups, pile: heap, news, newsTop, of: model };
}
