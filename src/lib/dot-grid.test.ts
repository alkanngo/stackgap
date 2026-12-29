import { describe, expect, test } from "vitest";
import { mass, pile, rows } from "./dot-grid";

/** Dots a path draws: each `h` or `v` segment holds one more than its whole length. */
const dots = (d: string) =>
  [...d.matchAll(/[hv](\d+(?:\.\d+)?)/g)].reduce((sum, m) => sum + Math.floor(Number(m[1])) + 1, 0);

describe("dot grid", () => {
  const shape = { aspect: 2, gap: 2, scale: [1, 1.5, 2] };

  test("every ad is one dot, inside the box, and nearer ones stand wider apart", () => {
    const counts = [2260, 716, 271];
    const { blocks, width, height, spare } = mass(counts, shape);
    for (const b of blocks) {
      // each column is one segment, as long as the dots it holds after the first
      const held = [...b.d.matchAll(/v([\d.]+)/g)].map(
        (m) => Math.round(Number(m[1]) / b.pitch) + 1,
      );
      expect(held.reduce((sum, n) => sum + n, 0)).toBe(b.n);
    }
    for (const [k, b] of blocks.entries()) {
      expect(b.n).toBe(counts[k]);
      expect(b.cols).toBe(Math.ceil(b.n / b.rows));
      expect(b.rows * b.pitch).toBeCloseTo(height);
    }
    expect(blocks[0]!.pitch).toBeLessThan(blocks[1]!.pitch);
    expect(blocks[1]!.pitch).toBeLessThan(blocks[2]!.pitch);
    expect(width).toBeCloseTo(2 * height);
    expect(spare).toBeGreaterThanOrEqual(0);
    expect(blocks.reduce((sum, b) => sum + b.cols * b.pitch, spare + 4)).toBeCloseTo(width);
  });

  test("an empty group takes no room", () => {
    const { blocks, spare, width } = mass([3, 0, 1], shape);
    expect(blocks[1]).toMatchObject({ n: 0, cols: 0, d: "" });
    expect(spare).toBeCloseTo(width - 2 - blocks[0]!.pitch - blocks[2]!.pitch);
  });

  test("rows and the pile hold their number", () => {
    expect(dots(rows(75, 20).d)).toBe(75);
    for (const n of [1, 70, 4000]) {
      const p = pile(n, 60, 100, 1.8);
      expect(dots(p.d)).toBe(n);
      expect(p.height * p.cell).toBeLessThanOrEqual(100);
    }
  });
});
