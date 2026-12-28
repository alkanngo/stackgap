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
 * columns at that step, the step shrinks with it. The over side has a column to itself, so its
 * dots are the largest.
 */
export const SHAPES = {
  phone: {
    bar: { pitch: 8, cols: 12, rows: 6 },
    over: { pitch: 10, cols: 7 },
    one: { pitch: 8, cols: 30 },
    far: { pitch: 5, cols: 70 },
    quiet: { pitch: 5, cols: 90 },
  },
  tablet: {
    bar: { pitch: 10, cols: 24, rows: 5 },
    over: { pitch: 14, cols: 12 },
    one: { pitch: 9, cols: 48 },
    far: { pitch: 5, cols: 100 },
    quiet: { pitch: 5, cols: 160 },
  },
  wide: {
    bar: { pitch: 12, cols: 16, rows: 5 },
    over: { pitch: 18, cols: 16 },
    one: { pitch: 9, cols: 90 },
    far: { pitch: 5, cols: 84 },
    quiet: { pitch: 5, cols: 230 },
  },
} as const;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored" | `row${number}`;

export type Shape = { cols: number; rows: number; pitch: number };

export function boxShape(key: GroupKey, n: number, mode: Mode): Shape {
  const shapes = SHAPES[mode];
  if (key.startsWith("row")) {
    // a bar: filled column by column, taller once it is as long as it may be
    const rows = Math.max(shapes.bar.rows, Math.ceil(n / shapes.bar.cols));
    return { cols: Math.ceil(n / rows), rows, pitch: shapes.bar.pitch };
  }
  const { cols, pitch } =
    shapes[key === "over" ? "over" : key === "one" ? "one" : key === "unscored" ? "quiet" : "far"];
  return { cols, rows: Math.ceil(n / cols), pitch };
}

/** A measured box, in CSS pixels from the top left of the field. */
export type Box = { key: GroupKey; left: number; top: number; width: number; height: number };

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
    const { cols, rows } = boxShape(key, ads.length, mode);
    // the grid step and its start fall on whole device pixels, or the gaps would be uneven
    const p = Math.max(1, Math.floor((box.width * dpr) / cols + 0.01)) / dpr;
    const fromRight = key !== "over" && key !== "unscored";
    const edge = Math.round((fromRight ? box.left + box.width : box.left) * dpr) / dpr;
    const top = Math.round(box.top * dpr) / dpr;
    const dot = Math.max(2, Math.round(p * dpr * (p < 6 ? 0.72 : 0.82)));
    // the short side fills from the line leftwards, the rest from the left
    ads.forEach((i, k) => {
      const across = row ? Math.floor(k / rows) : k % cols;
      const down = row ? k % rows : Math.floor(k / cols);
      x[i] = fromRight ? edge - (across + 0.5) * p : edge + (across + 0.5) * p;
      y[i] = top + (down + 0.5) * p;
      size[i] = dot;
      far[i] = key === "two" || key === "more" ? 1 : 0;
      flies[i] = row || key === "one" || key === "over" ? 1 : 0;
    });
    groups.push({
      key,
      ads: key === "over" ? model.over : ads,
      left: box.left - REACH,
      top: box.top - REACH,
      right: box.left + box.width + REACH,
      bottom: box.top + box.height + REACH,
    });
  }
  return { ...frame, x, y, size, far, flies, groups, pile };
}
