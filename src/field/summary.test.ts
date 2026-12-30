import { describe, expect, it } from "vitest";
import { closestAds, fieldModel } from "./summary";
import { syntheticPayload } from "./test-payload";

describe("the closest ads", () => {
  const data = syntheticPayload(600);

  it.each([[["s0"]], [["s30"]], [["s2", "s9"]]])(
    "each ask for one of my skills at least, of %j",
    (owned) => {
      const closest = closestAds(data, fieldModel(data, owned), 5);
      expect(closest.length).toBeGreaterThan(0);
      for (const { ad, missing } of closest) {
        expect(missing.length).toBeLessThan(data.offsets[ad + 1]! - data.offsets[ad]!);
      }
    },
  );

  it.each([[["s0"]], [["s2", "s9"]]])(
    "are read by percentage, falling, then fewest missing, then newest, of %j",
    (owned) => {
      const model = fieldModel(data, owned);
      const read = closestAds(data, model, 40).map(({ ad, missing }) => [
        -Math.floor((100 * model.have[ad]!) / model.total[ad]!),
        missing.length,
        ad,
      ]);
      expect(read.length).toBeGreaterThan(1);
      expect(read).toEqual(
        [...read].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!),
      );
    },
  );

  it("are none with no skills", () => {
    expect(closestAds(data, fieldModel(data, []), 5)).toEqual([]);
  });
});
