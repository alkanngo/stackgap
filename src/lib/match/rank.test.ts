import { describe, expect, it } from "vitest";
import { compareBest, namesFew, type Standing } from "./rank";

const ad = (matched: number, have: number, total: number, scored = true): Standing => ({
  matched,
  have,
  total,
  scored,
});

describe("the order of the best ads", () => {
  it("puts over the line first, then the skills matched, then the match", () => {
    const fiveOfSix = ad(5, 17, 20);
    const twoOfTwo = ad(2, 8, 8);
    const threeOfFour = ad(3, 12, 16);
    const threeOfThree = ad(3, 12, 12);
    const shortWithMany = ad(9, 36, 80);
    const unscored = ad(1, 4, 4, false);
    expect(
      [unscored, shortWithMany, twoOfTwo, threeOfFour, fiveOfSix, threeOfThree].sort(compareBest),
    ).toEqual([fiveOfSix, threeOfThree, threeOfFour, twoOfTwo, shortWithMany, unscored]);
  });

  it("leaves equal ads to their age", () => {
    expect(compareBest(ad(2, 6, 8), ad(2, 9, 12))).toBe(0);
  });

  it("calls two skills few, and no other number", () => {
    expect([1, 2, 3].map(namesFew)).toEqual([false, true, false]);
  });
});
