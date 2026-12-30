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

  it("are none with no skills", () => {
    expect(closestAds(data, fieldModel(data, []), 5)).toEqual([]);
  });
});
