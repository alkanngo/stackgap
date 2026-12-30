import { describe, expect, it } from "vitest";
import { compareBest, type Standing } from "./rank";

const ad = (have: number, total: number, scored = true): Standing => ({ have, total, scored });

describe("the order of the best ads", () => {
  it("puts the ads over the line first, those that use most of my skills at the top", () => {
    const fiveOfSix = ad(20, 24);
    const threeOfFour = ad(12, 16);
    const twoOfTwo = ad(8, 8);
    expect([twoOfTwo, threeOfFour, fiveOfSix].sort(compareBest)).toEqual([
      fiveOfSix,
      threeOfFour,
      twoOfTwo,
    ]);
  });

  it("lets the match decide between ads over the line that use as much", () => {
    const all = ad(12, 12);
    const most = ad(12, 16);
    expect([most, all].sort(compareBest)).toEqual([all, most]);
  });

  it("orders the ads below the line by match, then by the weight held", () => {
    const half = ad(8, 16);
    const muchOfFarMore = ad(36, 80);
    const halfOfMore = ad(12, 24);
    const unscored = ad(4, 4, false);
    const over = ad(8, 8);
    expect([unscored, muchOfFarMore, half, over, halfOfMore].sort(compareBest)).toEqual([
      over,
      halfOfMore,
      half,
      muchOfFarMore,
      unscored,
    ]);
  });

  it("leaves equal ads to their age", () => {
    expect(compareBest(ad(6, 8), ad(6, 8))).toBe(0);
    expect(compareBest(ad(4, 8), ad(4, 8))).toBe(0);
  });
});
