/**
 * The frozen field: one dot per scored ad, stacked in ten columns by how much of
 * the ad the stack covered. The fourth column from the right starts at 70 %, so
 * the page's rule runs between short and over.
 */
import type { ReportPayload } from "@/contract";

export type Snapshot = {
  width: number;
  height: number;
  /** Dot diameter, in the units of the view box. */
  dot: number;
  /** SVG path data: one zero-length stroke per ad, drawn with round caps. */
  short: string;
  over: string;
};

export function snapshot(
  histogram: ReportPayload["histogram"],
  width: number,
  maxHeight: number,
): Snapshot {
  const column = width / histogram.length;
  const inset = Math.max(3, column * 0.08);
  const tallest = Math.max(1, ...histogram);
  let pitch = 9;
  const rows = (p: number) =>
    Math.ceil(tallest / Math.max(1, Math.floor((column - 2 * inset) / p)));
  while (pitch > 1 && rows(pitch) * pitch > maxHeight) pitch -= 0.25;
  const cols = Math.max(1, Math.floor((column - 2 * inset) / pitch));
  const height = Math.ceil(rows(pitch) * pitch);
  const round = (v: number) => Math.round(v * 10) / 10;
  const paths = ["", ""];
  histogram.forEach((count, bucket) => {
    const over = bucket >= 7 ? 1 : 0;
    // columns lean on the line: short ones fill from their right, over ones from their left
    for (let k = 0; k < count; k++) {
      const across = ((k % cols) + 0.5) * pitch + inset;
      const x = over ? bucket * column + across : (bucket + 1) * column - across;
      const y = height - (Math.floor(k / cols) + 0.5) * pitch;
      paths[over] += `M${round(x)} ${round(y)}h0`;
    }
  });
  return { width, height, dot: round(pitch * 0.76), short: paths[0]!, over: paths[1]! };
}

export const bandLabel = (bucket: number) =>
  `${bucket * 10}–${bucket === 9 ? 100 : bucket * 10 + 9}`;
