import { describe, expect, it } from "vitest";
import { compareBest, type Standing } from "./rank";

const ad = (have: number, total: number, skillCount = 4, scored = true): Standing => ({
  have,
  total,
  skillCount,
  scored,
});

describe("the order of the best ads", () => {
  it("puts the matches that name four skills or more first, by match", () => {
    const fiveOfSix = ad(20, 24, 6);
    const threeOfFour = ad(12, 16, 4);
    const twoOfTwo = ad(8, 8, 2);
    const twoOfThree = ad(8, 10, 3);
    expect([twoOfThree, threeOfFour, twoOfTwo, fiveOfSix].sort(compareBest)).toEqual([
      fiveOfSix,
      threeOfFour,
      twoOfTwo,
      twoOfThree,
    ]);
  });

  it("lets the weight held decide between equal matches", () => {
    const little = ad(12, 16, 4);
    const much = ad(24, 32, 8);
    expect([little, much].sort(compareBest)).toEqual([much, little]);
  });

  it("orders the ads below the line by match, then by the weight held", () => {
    const half = ad(8, 16);
    const muchOfFarMore = ad(36, 80, 20);
    const halfOfMore = ad(12, 24, 6);
    const unscored = ad(4, 4, 1, false);
    const over = ad(8, 8, 2);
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
