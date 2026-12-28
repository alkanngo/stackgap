import { describe, expect, test } from "vitest";
import { mass, pile, rows } from "./dot-grid";

/** Dots a path draws: each `h` or `v` segment holds one more than its whole length. */
const dots = (d: string) =>
  [...d.matchAll(/[hv](\d+(?:\.\d+)?)/g)].reduce((sum, m) => sum + Math.floor(Number(m[1])) + 1, 0);

describe("dot grid", () => {
  test("every ad is one dot, inside the box", () => {
    const counts = [2260, 716, 271];
    const { blocks, width, rows: high, spare } = mass(counts, 2, 2, 24);
    expect(blocks.map((b) => dots(b.d))).toEqual(counts);
    expect(width).toBe(Math.round(2 * high));
    expect(spare).toBeGreaterThanOrEqual(0);
    expect(blocks.reduce((sum, b) => sum + b.cols, spare + 4)).toBe(width);
  });

  test("an empty group takes no room, and few ads do not grow huge", () => {
    const { blocks, rows: high, spare, width } = mass([3, 0, 1], 2, 2, 24);
    expect(high).toBe(24);
    expect(blocks[1]).toEqual({ n: 0, cols: 0, d: "" });
    expect(spare).toBe(width - 4);
  });

  test("rows and the pile hold their number", () => {
    expect(dots(rows(75, 20).d)).toBe(75);
    for (const n of [1, 70, 4000]) {
      const p = pile(n, 60, 100);
      expect(dots(p.d)).toBe(n);
      expect(p.height * p.cell).toBeLessThanOrEqual(100);
    }
  });
});
