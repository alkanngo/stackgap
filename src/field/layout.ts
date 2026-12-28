/**
 * Where every dot goes. The page lays out in normal flow, with an empty box for the mass, one for
 * the pile and one for the ads without a score; the boxes are measured and filled here, with the
 * same geometry as the picture of a report (@/lib/dot-grid). So no dot can land on words.
 */
import { columnCell, mass, pile, rowCell } from "../lib/dot-grid";
import { restGroups, type FieldModel } from "./model";

export const WIDE_FROM = 1180;
export const TABLET_FROM = 640;

export type Mode = "phone" | "tablet" | "wide";

/** The box of the mass, short of the line: how wide for its height, and the grid it starts from. */
export const MASS_SHAPES = {
  phone: { aspect: 1.35, gap: 4, minRows: 40 },
  wide: { aspect: 2.2, gap: 3, minRows: 24 },
} as const;

export const massShape = (mode: Mode) => MASS_SHAPES[mode === "phone" ? "phone" : "wide"];

/** The share of a grid step a dot fills. */
const DOT = 0.74;

export type GroupKey = "over" | "one" | "two" | "more" | "unscored";

export type BoxKey = "mass" | "over" | "unscored";

/** A measured box, in CSS pixels from the top left of the field. */
export type Box = { key: BoxKey; left: number; top: number; width: number; height: number };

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
  /** How far from the line: 0 one skill short (or over, or without a score), 1 two, 2 more. */
  far: Uint8Array;
  /** The grid step of the mass, in CSS pixels. */
  step: number;
  groups: Group[];
  /** The ads over the line in the order they are piled. */
  pile: number[];
};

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
  // those already over keep their places; newcomers come on top
  const over = new Set(model.over);
  const kept = before?.pile.filter((i) => over.has(i)) ?? [];
  const were = new Set(kept);
  const heap = [...kept, ...model.over.filter((i) => !were.has(i))];

  const x = new Float32Array(model.n).fill(NaN);
  const y = new Float32Array(model.n).fill(NaN);
  const size = new Uint8Array(model.n);
  const far = new Uint8Array(model.n);
  const groups: Group[] = [];
  const dotOf = (step: number) => Math.max(2, Math.round(step * DOT * dpr));

  const short = [rest.more, rest.two, rest.one];
  const grid = mass(
    short.map((ads) => ads.length),
    shape.aspect,
    shape.gap,
    shape.minRows,
  );
  // one step for every dot that is not over the line
  const massBox = boxes.find((box) => box.key === "mass");
  const step = massBox ? Math.min(massBox.width / grid.width, massBox.height / grid.rows) : 0;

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
    const dot = dotOf(step);
    grid.blocks.forEach((block, at) => {
      const ads = short[at]!;
      if (block.right === undefined) return;
      ads.forEach((i, k) => {
        const [column, row] = columnCell(block.right!, grid.rows, k);
        x[i] = origin + column * step;
        y[i] = massBox.top + row * step;
        size[i] = dot;
        far[i] = 2 - at;
      });
      group(
        (["more", "two", "one"] as const)[at]!,
        ads,
        origin + (block.right - block.cols) * step,
        massBox.top,
        block.cols * step,
        massBox.height,
      );
    });
  }

  for (const box of boxes) {
    if (box.key === "over" && heap.length && step > 0) {
      // twice the dot of the mass, the one difference in size, while the pile has room for it
      const dots = pile(heap.length, box.width / step, box.height / step, 2);
      const cell = dots.cell * step;
      const bottom = box.top + box.height;
      heap.forEach((i, k) => {
        const [column, row] = rowCell(k, dots.width);
        x[i] = box.left + column * cell;
        y[i] = bottom - row * cell;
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
  return { ...frame, x, y, size, far, step, groups, pile: heap };
}
