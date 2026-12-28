import { describe, expect, it } from "vitest";
import { createFieldIndex, nextBestSkill, scoreAll } from "./index";
import { fieldOf, random, randomAds } from "./fixtures";

/** Median of repeated runs, so one scheduling hiccup on a shared machine does not decide. */
function median(run: () => void): number {
  for (let i = 0; i < 5; i++) run();
  const times = Array.from({ length: 21 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return times[10]!;
}

describe("speed at 4,500 ads and 200 skills", () => {
  const next = random(1);
  const slugs = Array.from({ length: 200 }, (_, i) => `skill-${i}`);
  const index = createFieldIndex(fieldOf(slugs, randomAds(next, slugs, 4500, 20)));
  const mine = slugs.slice(0, 20);

  // Targets are 4 ms and 25 ms; the limits leave room for slow or busy CI machines.
  it("scores every ad", () => {
    const ms = median(() => scoreAll(index, mine));
    console.log(`scoreAll median ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(20);
  });

  it("finds the next best skill", () => {
    const ms = median(() => nextBestSkill(index, mine));
    console.log(`nextBestSkill (with scoreAll) median ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(100);
  });
});
