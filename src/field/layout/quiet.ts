import type { Note } from "./types";

/**
 * The zone for ads without a score: flat rows along the bottom, short of the
 * rule, under its own label. Returns the height it takes, label included.
 */
export const QUIET_LABEL = 22;

export function quietRows(count: number, width: number, pitch: number) {
  const perRow = Math.max(1, Math.floor(width / pitch));
  const rows = Math.ceil(count / perRow);
  return { perRow, rows, height: count > 0 ? QUIET_LABEL + rows * pitch : 0 };
}

export function quietNote(count: number, x: number, y: number, align: "left" | "right"): Note {
  return {
    kind: "count",
    id: "quiet",
    metric: "field.unscored",
    value: count,
    before: "No score (under 2 skills): ",
    x,
    y,
    align,
  };
}
