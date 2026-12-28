import { ZONE } from "../model";
import { quietNote, quietRows, QUIET_LABEL } from "./quiet";
import {
  fitPitch,
  LINE_AT,
  QUIET_SCALE,
  type FieldLayout,
  type LayoutFn,
  type Note,
} from "./types";

const HEAD = 24;
const FOOT = 22;
/** The furthest a dot may sit from its own match, as a share of the width. */
export const SWARM_REACH = 0.045;
/** ...but never less than this many pixels, so that dots stay visible on a phone. */
export const SWARM_MIN_REACH = 40;

/**
 * Dots packed along match %: each sits in the free column nearest its own match,
 * on its own side of the rule, and columns grow outwards from the middle.
 */
export const beeswarm: LayoutFn = (model, width, height) => {
  const { n, zone, have, total } = model;
  const lineX = width * LINE_AT;
  const scored: number[] = [];
  const quiet: number[] = [];
  for (let i = 0; i < n; i++) (zone[i] === ZONE.unscored ? quiet : scored).push(i);
  const ratio = (i: number) => have[i]! / total[i]!;
  scored.sort((a, b) => ratio(a) - ratio(b) || a - b);

  return fitPitch<FieldLayout>((pitch) => {
    const gap = Math.max(3, pitch * 0.6);
    const q = quietRows(quiet.length, lineX - gap, pitch * QUIET_SCALE);
    const top = HEAD;
    const bottom = height - q.height - FOOT;
    let rows = Math.floor((bottom - top) / pitch);
    if (rows % 2 === 0) rows -= 1;
    if (rows < 1) return null;
    const mid = (top + bottom) / 2;
    // side 0 counts columns leftwards from the rule, side 1 rightwards
    const cols = [
      Math.floor((lineX - gap) / pitch),
      Math.floor((width - lineX - gap) / pitch),
    ] as const;
    const fill = [new Int32Array(cols[0]), new Int32Array(cols[1])] as const;
    const spread = Math.max(2, rows * 0.22);
    const reach = Math.ceil(Math.max(width * SWARM_REACH, SWARM_MIN_REACH) / pitch);
    const x = new Float32Array(n);
    const y = new Float32Array(n);

    for (const i of scored) {
      const side = zone[i] === ZONE.over ? 1 : 0;
      const target = Math.abs(ratio(i) * width - lineX) / pitch - 0.5;
      const column = fill[side]!;
      const want = Math.min(column.length - 1, Math.max(0, Math.round(target)));
      let best = -1;
      let cost = Infinity;
      for (let c = 0; c < column.length; c++) {
        if (column[c]! >= rows || Math.abs(c - want) > reach) continue;
        const next = column[c]! + spread * Math.abs(c - want);
        if (next < cost) {
          cost = next;
          best = c;
        }
      }
      if (best < 0) return null;
      const j = column[best]!++;
      const step = j % 2 === 1 ? (j + 1) / 2 : -j / 2;
      const off = gap + (best + 0.5) * pitch;
      x[i] = side === 1 ? lineX + off : lineX - off;
      y[i] = mid + step * pitch;
    }

    const quietPitch = pitch * QUIET_SCALE;
    const size = new Float32Array(n).fill(pitch * 0.82);
    const quietTop = height - q.height + QUIET_LABEL;
    quiet.forEach((i, k) => {
      size[i] = quietPitch * 0.72;
      x[i] = ((k % q.perRow) + 0.5) * quietPitch;
      y[i] = quietTop + (Math.floor(k / q.perRow) + 0.5) * quietPitch;
    });

    const axisY = bottom + 4;
    const notes: Note[] = [
      { kind: "label", id: "short", text: "← short of 70 %", x: lineX - 8, y: 0, align: "right" },
      {
        kind: "label",
        id: "over",
        text: "over →",
        x: lineX + 8,
        y: 0,
        align: "left",
        tone: "over",
      },
      ...[0, 20, 40, 60, 80, 100].map((at): Note => {
        const align = at === 0 ? "left" : at === 100 ? "right" : "center";
        const text = at === 0 ? "0 % match" : `${at} %`;
        return { kind: "label", id: `t${at}`, text, x: (width * at) / 100, y: axisY, align };
      }),
    ];
    if (quiet.length) notes.push(quietNote(quiet.length, 0, height - q.height + 2, "left"));
    return {
      width,
      height,
      x,
      y,
      size,
      pitch,
      shape: "circle",
      notes,
    };
  });
};
