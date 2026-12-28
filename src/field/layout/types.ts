import type { FieldModel } from "../model";

/** Where the rule sits, as a share of the width: the same 70 % as the page's. */
export const LINE_AT = 0.7;

export type Note =
  /** A plain label. `align` says which edge of the text `x` is. */
  | {
      kind: "label";
      id: string;
      text: string;
      x: number;
      y: number;
      align: Align;
      tone?: "over";
    }
  /** A number that the query `metric` defines. */
  | {
      kind: "count";
      id: string;
      metric: string;
      value: number;
      x: number;
      y: number;
      align: Align;
      tone?: "over";
      before?: string;
      after?: string;
    }
  /** A lane of ads one skill short of the line; choosing it adds the skill. */
  | { kind: "lane"; id: string; skill: number; count: number; x: number; y: number };

export type Align = "left" | "center" | "right";

export type FieldLayout = {
  width: number;
  height: number;
  /** Dot centres in CSS pixels. */
  x: Float32Array;
  y: Float32Array;
  /** Each dot's diameter or square side in CSS pixels. */
  size: Float32Array;
  /**
   * Grid steps: no two centres are closer than the mean of their two dots'
   * sizes, and dots of one group sit on a grid of this step.
   */
  pitch: number;
  shape: "circle" | "square";
  notes: Note[];
};

export type LayoutFn = (model: FieldModel, width: number, height: number) => FieldLayout;

export const MAX_PITCH = 12;
export const MIN_PITCH = 1.25;
/** Unscored ads take less room than the ads the reader can move. */
export const QUIET_SCALE = 0.62;

/** The largest pitch at which `place` fits everything; `place` returns null when it does not. */
export function fitPitch<T>(place: (pitch: number) => T | null): T {
  let pitch = MAX_PITCH;
  for (;;) {
    const placed = place(pitch);
    if (placed) return placed;
    if (pitch <= MIN_PITCH) throw new RangeError("field too small for this many ads");
    pitch = Math.max(MIN_PITCH, pitch * 0.94);
  }
}
