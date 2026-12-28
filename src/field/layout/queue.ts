import { ZONE, type FieldModel } from "../model";
import {
  fitPitch,
  LINE_AT,
  QUIET_SCALE,
  type FieldLayout,
  type LayoutFn,
  type Note,
} from "./types";

export const MAX_LANES = 5;
const HEAD = 22;
/** A lane is one row, tall enough to touch. */
export const LANE_ROW = 44;
const BAR = 30;
/** Room kept left of the longest bar for its skill name. */
const NAME = 168;
const LANE_PITCH = 11;
const BLOCK_LABEL = 22;
const BLOCK_GAP = 8;

type Block = { ids: number[]; id: string; metric: string; text: string };

function blocks(model: FieldModel) {
  const shown = model.lanes.slice(0, MAX_LANES);
  const inLane = new Uint8Array(model.n);
  for (const lane of shown) for (const i of lane.ads) inLane[i] = 1;
  const rest: Block[] = [
    { ids: [], id: "one", metric: "field.one-short-other", text: "One other skill short: " },
    { ids: [], id: "two", metric: "field.two-short", text: "Two skills short: " },
    { ids: [], id: "more", metric: "field.more-short", text: "Three or more short: " },
    { ids: [], id: "quiet", metric: "field.unscored", text: "No score (under 2 skills): " },
  ];
  const over: number[] = [];
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] === ZONE.over) over.push(i);
    else if (model.zone[i] === ZONE.unscored) rest[3]!.ids.push(i);
    else if (!inLane[i]) rest[Math.min(2, Math.max(0, model.need[i]! - 1))]!.ids.push(i);
  }
  return { shown, rest: rest.filter((b) => b.ids.length > 0), over };
}

/**
 * The queue at the line: ads one skill short stand against the rule, one bar per
 * missing skill, bar length = ads. Everything further off waits below, finer.
 */
export const queue: LayoutFn = (model, width, height) => {
  const { n } = model;
  const lineX = width * LINE_AT;
  const { shown, rest, over } = blocks(model);
  const longest = Math.max(1, ...shown.map((lane) => lane.ads.length));

  // lanes: the largest square that lets the longest bar stop short of its name
  const lanePitch = fitPitch((pitch) => {
    if (pitch > LANE_PITCH) return null;
    const thick = Math.floor(BAR / pitch);
    const room = lineX - Math.max(3, pitch) - Math.min(NAME, lineX * 0.66);
    return Math.ceil(longest / thick) * pitch <= room ? pitch : null;
  });
  const thick = Math.floor(BAR / lanePitch);
  const gap = Math.max(3, lanePitch * 0.6);
  const lanesBottom = HEAD + shown.length * LANE_ROW;

  // the crossed ads keep the lanes' square for as long as they fit beside them
  const overPitch = fitPitch((pitch) => {
    if (pitch > lanePitch) return null;
    const cols = Math.floor((width - lineX - gap) / pitch);
    return cols >= 1 && HEAD + 8 + Math.ceil(over.length / cols) * pitch <= height ? pitch : null;
  });

  return fitPitch<FieldLayout>((pitch) => {
    if (pitch > lanePitch * 0.8) return null;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const size = new Float32Array(n);
    const notes: Note[] = [
      {
        kind: "label",
        id: "short",
        text: shown.length ? "One skill short of the line" : "← short of 70 %",
        x: lineX - 8,
        y: 0,
        align: "right",
      },
      {
        kind: "count",
        id: "over",
        metric: "field.over",
        value: over.length,
        after: " over →",
        x: lineX + 8,
        y: 0,
        align: "left",
        tone: "over",
      },
    ];

    shown.forEach((lane, row) => {
      const top = HEAD + row * LANE_ROW;
      const inset = (LANE_ROW - thick * lanePitch) / 2;
      lane.ads.forEach((i, k) => {
        x[i] = lineX - gap - (Math.floor(k / thick) + 0.5) * lanePitch;
        y[i] = top + inset + ((k % thick) + 0.5) * lanePitch;
        size[i] = lanePitch * 0.8;
      });
      notes.push({
        kind: "lane",
        id: `lane${lane.skill}`,
        skill: lane.skill,
        count: lane.ads.length,
        x: lineX - gap - Math.ceil(lane.ads.length / thick) * lanePitch - 8,
        y: top,
      });
    });

    let top = lanesBottom;
    for (const block of rest) {
      top += BLOCK_GAP;
      notes.push({
        kind: "count",
        id: block.id,
        metric: block.metric,
        value: block.ids.length,
        before: block.text,
        x: lineX - 8,
        y: top,
        align: "right",
      });
      top += BLOCK_LABEL;
      const quiet = block.id === "quiet";
      const step = quiet ? pitch * QUIET_SCALE : pitch;
      const cols = Math.floor((lineX - gap) / step);
      block.ids.forEach((i, k) => {
        x[i] = lineX - gap - ((k % cols) + 0.5) * step;
        y[i] = top + (Math.floor(k / cols) + 0.5) * step;
        size[i] = step * (quiet ? 0.72 : 0.78);
      });
      top += Math.ceil(block.ids.length / cols) * step;
    }
    if (top > height) return null;

    const overCols = Math.floor((width - lineX - gap) / overPitch);
    over.forEach((i, k) => {
      x[i] = lineX + gap + ((k % overCols) + 0.5) * overPitch;
      y[i] = HEAD + 8 + (Math.floor(k / overCols) + 0.5) * overPitch;
      size[i] = overPitch * 0.8;
    });

    return { width, height, x, y, size, pitch, shape: "square", notes };
  });
};
