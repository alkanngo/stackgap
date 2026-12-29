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
 * The mass, short of the line: the box (how wide for its height), how large the dots of the three
 * groups are against each other, far to near, and how high the box is in far pitches. Nearer is
 * larger. The height is fixed, so that a group's dots have one size in every state that fits the
 * box. The groups are packed towards the line, `gap` CSS pixels apart (the style sheet's
 * --group-gap, for their heads), and none takes less than `min`, which is room for its head.
 */
export const MASS_SHAPES = {
  phone: { aspect: 0.95, scale: [1, 1.5, 2.2], height: 84 },
  wide: { aspect: 2.2, scale: [1, 1.6, 2.3], height: 54 },
} as const;

export const GROUP_GAP = { phone: 11, tablet: 18, wide: 28 };
export const GROUP_MIN = { phone: 48, tablet: 58, wide: 88 };

export const massShape = (mode: Mode) => MASS_SHAPES[mode === "phone" ? "phone" : "wide"];

/** The groups' own grids, far to near: down, then towards the far side. `width` in grid units. */
export function massBlocks(
  counts: readonly number[],
  { scale, height }: { scale: readonly number[]; height: number },
) {
  return counts.map((n, k) => {
    const rows = Math.max(1, Math.floor(height / scale[k]!));
    const pitch = height / rows;
    return { n, rows, pitch, width: Math.ceil(n / rows) * pitch };
  });
}

/**
 * What may hold the step down, one limit for each choice of the groups that take `min` and no
 * less: the units that grow with the step, and how many take `min`. The farthest never does: its
 * head has all that is left. The least of the limits is the largest step that fits.
 */
export function stepLimits(blocks: readonly { n: number; width: number }[]) {
  const [far, ...rest] = blocks.filter((block) => block.n > 0);
  let limits = [{ units: far?.width ?? 0, held: 0 }];
  for (const { width } of rest) {
    limits = limits.flatMap(({ units, held }) => [
      { units: units + width, held },
      { units, held: held + 1 },
    ]);
  }
  return limits;
}

/** The step of the pile, in CSS pixels, while its box holds it. */
const PILE_STEP = { phone: 11, tablet: 16, wide: 22 };
const NEARER = 1.25;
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
 * Where a dot on its way is, `share` of the way from one place to the other. A straight line,
 * unless that would cross the line of the page among the words beside it, over the pile or under
 * it: then the dot goes by way of the line, where the words end, and settles from there.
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
  const crosses = (from.x - lineX) * (to.x - lineX) < 0;
  const at = crosses ? along(from, to, (lineX - from.x) / (to.x - from.x)).y : clear;
  if (at >= clear && at <= floor) return along(from, to, share);
  const via = { x: lineX, y: Math.min(floor, Math.max(clear, at)) };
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
  const blocks = massBlocks(
    short.map((ads) => ads.length),
    shape,
  );
  const massBox = boxes.find((box) => box.key === "mass");
  const apart = GROUP_GAP[frame.mode];
  const filled = blocks.filter((block) => block.n > 0);
  // CSS pixels to one unit: the box's height gives it, unless the groups would not fit side by
  // side, and then every size gives way by the same factor
  const room = massBox ? massBox.width - apart * Math.max(0, filled.length - 1) : 0;
  const step = massBox
    ? Math.min(
        massBox.height / shape.height,
        ...stepLimits(blocks).map(
          ({ units, held }) => (room - held * GROUP_MIN[frame.mode]) / (units || 1),
        ),
      )
    : 0;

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
    // the first stands against the line
    let edge = massBox.left + massBox.width;
    for (const at of [2, 1, 0]) {
      const block = blocks[at]!;
      const ads = short[at]!;
      if (!block.n) continue;
      // the farthest dots are tiny and many: on a fine screen they stand whole device pixels
      // apart, or their rows beat against the screen's and the tone ripples
      const fine = at === 0 && dpr >= 2 && block.pitch * step * dpr >= 2;
      const pitch = fine ? Math.floor(block.pitch * step * dpr) / dpr : block.pitch * step;
      const dot = dotOf(pitch);
      ads.forEach((i, k) => {
        const [column, row] = columnCell(edge, { rows: block.rows, pitch }, k);
        x[i] = column;
        y[i] = massBox.top + row;
        size[i] = dot;
        far[i] = 2 - at;
      });
      const width = block.width * step;
      group(
        (["more", "two", "one"] as const)[at]!,
        ads,
        edge - width,
        massBox.top,
        width,
        massBox.height,
      );
      edge -= Math.max(width, GROUP_MIN[frame.mode]) + apart;
    }
    groups.reverse();
  }

  for (const box of boxes) {
    if (box.key === "over" && heap.length && step > 0) {
      // one step for every number of matches, so that they too keep their size; closer only when
      // the box cannot hold them
      const most = Math.max(PILE_STEP[frame.mode], NEARER * blocks[2]!.pitch * step);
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
  const floor = (frame.floor ?? Infinity) - CLEARANCE;
  return {
    ...frame,
    x,
    y,
    size,
    far,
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
