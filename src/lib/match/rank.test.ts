import { describe, expect, it } from "vitest";
import { compareBest, namesFew, type Standing } from "./rank";

const ad = (matched: number, have: number, total: number, scored = true): Standing => ({
  matched,
  have,
  total,
  scored,
});

describe("the order of the best ads", () => {
  it("puts over the line first, then the match, then the skills matched", () => {
    const fiveOfFive = ad(5, 20, 20);
    const twoOfTwo = ad(2, 8, 8);
    const fiveOfSix = ad(5, 17, 20);
    const threeOfFour = ad(3, 12, 16);
    const shortWithMany = ad(9, 36, 80);
    const unscored = ad(1, 4, 4, false);
    expect(
      [unscored, shortWithMany, threeOfFour, twoOfTwo, fiveOfSix, fiveOfFive].sort(compareBest),
    ).toEqual([fiveOfFive, twoOfTwo, fiveOfSix, threeOfFour, shortWithMany, unscored]);
  });

  it("leaves equal ads to their age", () => {
    expect(compareBest(ad(2, 6, 8), ad(2, 9, 12))).toBe(0);
  });

  it("calls two skills few, and no other number", () => {
    expect([1, 2, 3].map(namesFew)).toEqual([false, true, false]);
  });
});
