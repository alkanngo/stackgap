import { matchStep, stepCounts, ZONE } from "../model";
import { quietNote, quietRows, QUIET_LABEL } from "./quiet";
import {
  fitPitch,
  LINE_AT,
  QUIET_SCALE,
  type FieldLayout,
  type LayoutFn,
  type Note,
} from "./types";

const HEAD = 44;
const FOOT = 22;

/**
 * Every ad has one cell. Ten columns of ten match points each, filled from the
 * floor, so a column's area is its count; the rule is the border of column 8.
 */
export const lattice: LayoutFn = (model, width, height) => {
  const { n, zone, have, total } = model;
  const counts = stepCounts(model);
  const slot = width / 10;
  const gap = Math.max(3, slot * 0.1);
  const quiet: number[] = [];
  for (let i = 0; i < n; i++) if (zone[i] === ZONE.unscored) quiet.push(i);

  return fitPitch<FieldLayout>((pitch) => {
    const perRow = Math.floor((slot - gap) / pitch);
    if (perRow < 1) return null;
    const q = quietRows(quiet.length, width * LINE_AT - gap, pitch * QUIET_SCALE);
    const floor = height - q.height - FOOT;
    const room = floor - HEAD;
    if (counts.some((count) => Math.ceil(count / perRow) * pitch > room)) return null;

    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const filled = new Array<number>(10).fill(0);
    const inset = (slot - perRow * pitch) / 2;
    for (let i = 0; i < n; i++) {
      if (zone[i] === ZONE.unscored) continue;
      const step = matchStep(have[i]!, total[i]!);
      const k = filled[step]!++;
      x[i] = step * slot + inset + ((k % perRow) + 0.5) * pitch;
      y[i] = floor - (Math.floor(k / perRow) + 0.5) * pitch;
    }
    const quietPitch = pitch * QUIET_SCALE;
    const size = new Float32Array(n).fill(pitch * 0.78);
    const quietTop = height - q.height + QUIET_LABEL;
    quiet.forEach((i, k) => {
      size[i] = quietPitch * 0.72;
      x[i] = ((k % q.perRow) + 0.5) * quietPitch;
      y[i] = quietTop + (Math.floor(k / q.perRow) + 0.5) * quietPitch;
    });

    const notes: Note[] = [
      {
        kind: "label",
        id: "short",
        text: "← short of 70 %",
        x: width * LINE_AT - 8,
        y: 0,
        align: "right",
      },
      {
        kind: "label",
        id: "over",
        text: "over →",
        x: width * LINE_AT + 8,
        y: 0,
        align: "left",
        tone: "over",
      },
    ];
    counts.forEach((value, step) => {
      const centre = (step + 0.5) * slot;
      notes.push({
        kind: "count",
        id: `step${step}`,
        metric: `field.step-${step}`,
        value,
        x: centre,
        y: floor - Math.ceil(value / perRow) * pitch - 18,
        align: "center",
        ...(step >= 7 ? { tone: "over" as const } : {}),
      });
      notes.push({
        kind: "label",
        id: `tick${step}`,
        text: width < 640 ? `${step * 10}` : `${step * 10}–${step === 9 ? 100 : step * 10 + 9} %`,
        x: width < 640 ? step * slot + 2 : centre,
        y: floor + 4,
        align: width < 640 ? "left" : "center",
      });
    });
    if (quiet.length) notes.push(quietNote(quiet.length, 0, height - q.height + 2, "left"));
    return {
      width,
      height,
      x,
      y,
      size,
      pitch,
      shape: "square",
      notes,
    };
  });
};
