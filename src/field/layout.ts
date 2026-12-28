/**
 * Where every dot goes. The page lays out in normal flow, with an empty box for each group of
 * dots; the boxes are measured and filled here. So no dot can land on words, whatever their length
 * or font. A box's shape (columns, rows, grid step) follows from the number of its ads and the
 * viewport, so that it has its room before a dot is drawn.
 *
 * Everything meets at the line. Left of it: one bar per skill that moves ads, then the rest by how
 * many skills they lack, those further off drawn denser. Right of it: the ads over the line.
 */
import { restGroups, type FieldModel } from "./model";

/** Dot rows in one band of the dots of a frozen report. */
export const THICK = 5;

/** The compositions of a frozen report: where its line stands and the dots across the short side. */
export const MODES = {
  phone: { line: 0.58, cols: 48, maxPitch: 9 },
  tablet: { line: 0.7, cols: 60, maxPitch: 9 },
  wide: { line: 0.7, cols: 84, maxPitch: 10 },
} as const;

export type Mode = keyof typeof MODES;

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

/**
 * Grid step in CSS pixels and columns of each kind of box. Where a box is narrower than its
 * columns at that step, the step shrinks with it. One skill away and over the line share a step,
 * so that their counts compare by eye; only the further-off dots are smaller.
 *
 * A mass (`one` and everything further off) fills the width of its column: its columns here only
 * give the box its height, and the step and columns drawn follow from the width.
 */
export const SHAPES = {
  phone: {
    bar: { pitch: 8, cols: 20, rows: 2 },
    over: { pitch: 8, cols: 10 },
    one: { pitch: 8, cols: 30 },
    far: { pitch: 4, cols: 89 },
    quiet: { pitch: 4, cols: 89 },
  },
  tablet: {
    bar: { pitch: 10, cols: 14, rows: 2 },
    over: { pitch: 10, cols: 18 },
    one: { pitch: 10, cols: 46 },
    far: { pitch: 4, cols: 172 },
    quiet: { pitch: 4, cols: 172 },
  },
  wide: {
    bar: { pitch: 12, cols: 24, rows: 2 },
    over: { pitch: 12, cols: 24 },
    one: { pitch: 12, cols: 44 },
    far: { pitch: 4, cols: 66 },
    quiet: { pitch: 4, cols: 66 },
  },
} as const;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored" | `row${number}`;

export type Shape = { cols: number; rows: number; pitch: number };

export function boxShape(key: GroupKey, n: number, mode: Mode): Shape {
  const shapes = SHAPES[mode];
  if (key.startsWith("row")) {
    // a bar: a run of dots that ends at the line, so that its length shows its size; filled column
    // by column, and taller only once it is as long as it may be
    const rows = Math.max(shapes.bar.rows, Math.ceil(n / shapes.bar.cols));
    return { cols: Math.ceil(n / rows), rows, pitch: shapes.bar.pitch };
  }
  const { cols, pitch } =
    shapes[key === "over" ? "over" : key === "one" ? "one" : key === "unscored" ? "quiet" : "far"];
  return { cols, rows: Math.ceil(n / cols), pitch };
}

export const isMass = (key: GroupKey) => key !== "over" && !key.startsWith("row");

/** A measured box, in CSS pixels from the top left of the field. */
export type Box = {
  key: GroupKey;
  left: number;
  top: number;
  width: number;
  height: number;
  /** A mass under a label that reads from the left: it starts at that edge too. */
  start?: boolean;
};

const dotSize = (step: number, p: number) => Math.max(2, Math.round(step * (p < 6 ? 0.72 : 0.82)));

/**
 * The grid of a mass, in device pixels: the largest whole step, at most `most`,
 * at which the ads fit the box when every row is as wide as the box allows. The last dot of a row
 * needs no gap after it, so what is left over is less than a step.
 */
export function fill(n: number, width: number, height: number, most: number, dpr: number) {
  const across = (step: number) =>
    Math.max(1, Math.floor((width + step - dotSize(step, step / dpr)) / step));
  let step = Math.round(most);
  while (step > 1 && Math.ceil(n / across(step)) * step > height) step -= 1;
  return { step, cols: across(step) };
}

export type Frame = { width: number; height: number; lineX: number; dpr: number; mode: Mode };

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
  /** 1 for the ads more than one change from the line, drawn quieter. */
  far: Uint8Array;
  /** 1 where no words lie between the dot and the line: only such a dot may fly over it. */
  flies: Uint8Array;
  groups: Group[];
  /** The ads over the line in the order they are drawn. */
  pile: number[];
};

/** A finger may miss a box by this much. */
const REACH = 6;

export function layoutField(
  model: FieldModel,
  frame: Frame,
  boxes: readonly Box[],
  before: FieldLayout | null = null,
): FieldLayout {
  const { dpr, mode } = frame;
  const rest = restGroups(model);
  // those already over keep their order and close up; newcomers join at the end
  const over = new Set(model.over);
  const kept = before?.pile.filter((i) => over.has(i)) ?? [];
  const were = new Set(kept);
  const pile = [...kept, ...model.over.filter((i) => !were.has(i))];

  const x = new Float32Array(model.n);
  const y = new Float32Array(model.n);
  const size = new Uint8Array(model.n);
  const far = new Uint8Array(model.n);
  const flies = new Uint8Array(model.n);
  const groups: Group[] = [];

  for (const box of boxes) {
    const { key } = box;
    const row = key.startsWith("row");
    const ads = row
      ? (model.rows[Number(key.slice(3))]?.ads ?? [])
      : key === "over"
        ? pile
        : rest[key as "one" | "two" | "more" | "unscored"];
    if (!ads.length) continue;
    const shape = boxShape(key, ads.length, mode);
    const { rows } = shape;
    const mass = isMass(key);
    const { step, cols } = mass
      ? fill(
          ads.length,
          Math.floor(box.width * dpr + 0.01),
          Math.ceil(box.height * dpr),
          // one skill away keeps the step of the pile; further off may grow a little
          shape.pitch * dpr * (key === "one" ? 1 : 1.2),
          dpr,
        )
      : {
          step: Math.max(1, Math.floor((box.width * dpr) / shape.cols + 0.01)),
          cols: shape.cols,
        };
    // the grid step and its start fall on whole device pixels, or the gaps would be uneven
    const p = step / dpr;
    // bars end at the line; a mass keeps to the edge of its label
    const fromRight = mass ? !box.start : key !== "over";
    const dot = dotSize(step, p);
    // a mass's dots themselves reach its edge; elsewhere each stands in the middle of its cell
    const inset = (mass ? dot : step) / 2 / dpr;
    const snap = !mass ? Math.round : fromRight ? Math.floor : Math.ceil;
    const edge = snap((fromRight ? box.left + box.width : box.left) * dpr) / dpr;
    const top = Math.round(box.top * dpr) / dpr;
    ads.forEach((i, k) => {
      // a place left empty by a dot on its way (see holdModel)
      if (i < 0) return;
      const across = row ? Math.floor(k / rows) : k % cols;
      const down = row ? k % rows : Math.floor(k / cols);
      x[i] = fromRight ? edge - inset - across * p : edge + inset + across * p;
      y[i] = top + (down + 0.5) * p;
      size[i] = dot;
      far[i] = key === "two" || key === "more" ? 1 : 0;
      flies[i] = row || key === "one" || key === "over" ? 1 : 0;
    });
    groups.push({
      key,
      ads: key === "over" ? model.over : model.held ? ads.filter((i) => i >= 0) : ads,
      left: box.left - REACH,
      top: box.top - REACH,
      right: box.left + box.width + REACH,
      bottom: box.top + box.height + REACH,
    });
  }
  // an ad without a box is nowhere: no pointer and no arrow key finds it
  for (let i = 0; i < model.n; i++) if (!size[i]) x[i] = y[i] = NaN;
  return { ...frame, x, y, size, far, flies, groups, pile };
}
