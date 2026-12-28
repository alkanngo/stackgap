import { describe, expect, it } from "vitest";
import { buildHitIndex, neighbour } from "./hit";

// a plus sign around (50, 50), and one far dot
const x = Float32Array.from([50, 60, 40, 50, 50, 500]);
const y = Float32Array.from([50, 50, 50, 40, 60, 500]);

describe("buildHitIndex", () => {
  const index = buildHitIndex(x, y);
  it("finds the nearest dot within the radius", () => {
    expect(index.nearest(51, 49, 10)).toBe(0);
    expect(index.nearest(58, 51, 10)).toBe(1);
    expect(index.nearest(497, 503, 10)).toBe(5);
  });
  it("finds nothing outside the radius", () => {
    expect(index.nearest(200, 200, 22)).toBe(-1);
    expect(index.nearest(500, 511, 10)).toBe(-1);
  });
  it("looks across grid cells", () => {
    expect(index.nearest(23, 50, 22)).toBe(2);
  });
});

describe("neighbour", () => {
  it("moves to the nearest dot in the direction of the arrow", () => {
    expect(neighbour(x, y, 0, "right")).toBe(1);
    expect(neighbour(x, y, 0, "left")).toBe(2);
    expect(neighbour(x, y, 0, "up")).toBe(3);
    expect(neighbour(x, y, 0, "down")).toBe(4);
  });
  it("stays when there is nothing that way", () => {
    expect(neighbour(x, y, 5, "right")).toBe(5);
    expect(neighbour(x, y, 2, "left")).toBe(2);
  });
});
