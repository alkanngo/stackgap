import { describe, expect, it } from "vitest";
import {
  clipText,
  collide,
  findOverlaps,
  intersect,
  samplePoints,
  toLineBox,
  type Clip,
  type Run,
} from "./verify-layout-core";

const box = (left: number, top: number, w: number, h: number) => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

describe("boxes", () => {
  it("intersects, and returns null for boxes that only touch", () => {
    expect(intersect(box(0, 0, 10, 10), box(5, 5, 10, 10))).toEqual(box(5, 5, 5, 5));
    expect(intersect(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBeNull();
  });

  it("lets 2 px pass in either direction, and no more", () => {
    expect(collide(box(0, 0, 50, 20), box(48, 0, 50, 20))).toBe(false);
    expect(collide(box(0, 0, 50, 20), box(0, 18, 50, 20))).toBe(false);
    expect(collide(box(0, 0, 50, 20), box(47, 17, 50, 20))).toBe(true);
  });

  it("cuts a text box to its line box, never widening it", () => {
    expect(toLineBox(box(0, 0, 10, 110), 90)).toEqual(box(0, 10, 10, 90));
    expect(toLineBox(box(0, 0, 10, 20), 24)).toEqual(box(0, 0, 10, 20));
    expect(toLineBox(box(0, 0, 10, 20), null)).toEqual(box(0, 0, 10, 20));
  });

  it("samples only points inside the box", () => {
    const points = samplePoints(box(10, 20, 100, 16));
    expect(points).toHaveLength(15);
    for (const [x, y] of points) {
      expect(x).toBeGreaterThan(10);
      expect(x).toBeLessThan(110);
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(36);
    }
  });
});

const clip = (over: Partial<Clip> = {}): Clip => ({
  box: box(0, 0, 100, 40),
  x: "hidden",
  y: "hidden",
  ellipsis: false,
  clamp: false,
  ...over,
});

describe("clipping", () => {
  it("reports text cut by a hidden overflow, and keeps the visible part", () => {
    expect(clipText(box(50, 10, 100, 20), [clip()])).toEqual({
      visible: box(50, 10, 50, 20),
      cut: true,
    });
    expect(clipText(box(0, 30, 50, 20), [clip()]).cut).toBe(true);
    expect(clipText(box(0, 60, 50, 20), [clip()])).toEqual({ visible: null, cut: true });
  });

  it("accepts an ellipsis, a line clamp and a scroll container", () => {
    expect(clipText(box(50, 10, 100, 20), [clip({ ellipsis: true })]).cut).toBe(false);
    expect(clipText(box(0, 60, 50, 20), [clip({ clamp: true })]).cut).toBe(false);
    expect(clipText(box(50, 10, 100, 20), [clip({ x: "scroll" })]).cut).toBe(false);
    // inside a scroller, an outer hidden box cuts nothing that cannot be scrolled to
    expect(clipText(box(50, 10, 100, 20), [clip({ x: "scroll" }), clip()]).cut).toBe(false);
  });

  it("treats a one pixel box as meant for screen readers", () => {
    expect(clipText(box(0, 0, 50, 20), [clip({ box: box(0, 0, 1, 1) })])).toEqual({
      visible: null,
      cut: false,
    });
  });
});

const run = (text: string, at: ReturnType<typeof box>, chain: number[], stuck = false): Run => ({
  text,
  box: at,
  chain,
  stuck,
});

describe("overlapping text", () => {
  const at = box(0, 0, 80, 20);

  it("finds two unrelated runs that collide", () => {
    const found = findOverlaps([run("a", at, [1, 0]), run("b", box(40, 10, 80, 20), [2, 0])]);
    expect(found.map(([a, b]) => [a.text, b.text])).toEqual([["a", "b"]]);
  });

  it("ignores one element, ancestors, descendants and runs apart", () => {
    expect(findOverlaps([run("a", at, [1, 0]), run("b", at, [1, 0])])).toEqual([]);
    expect(findOverlaps([run("a", at, [1, 0]), run("b", at, [2, 1, 0])])).toEqual([]);
    expect(findOverlaps([run("a", at, [1, 0]), run("b", box(0, 20, 80, 20), [2, 0])])).toEqual([]);
  });

  it("leaves a fixed layer over the page to the covered check", () => {
    expect(findOverlaps([run("a", at, [1, 0]), run("b", at, [2, 0], true)])).toEqual([]);
  });
});
