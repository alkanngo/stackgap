import { describe, expect, it } from "vitest";
import { fieldPayloadSchema } from "../contract/field";
import { REGIONS } from "../contract/core";
import { inRegion, REGION_BITS } from "../lib/regions";
import { blockSizes, layoutField } from "./layout";
import { payloadForRegion } from "./region";
import { fieldModel, summarize } from "./summary";
import { syntheticPayload } from "./test-payload";

/** Ads spread over the regions by their place in the list; none lies in the Pacific. */
function spread(ads: number) {
  const payload = syntheticPayload(ads);
  const { europe, sweden, remote } = REGION_BITS;
  payload.regions = payload.ids.map(
    (_, i) => [0, europe, europe | sweden, REGION_BITS["north-america"], remote][i % 5]!,
  );
  payload.languages = payload.ids.map((_, i) => (i % 3 ? 0 : -1));
  return payload;
}

describe("the field of a region", () => {
  const all = spread(600);

  it("is the whole payload for Worldwide", () => {
    expect(payloadForRegion(all, "worldwide")).toBe(all);
  });

  it.each(REGIONS.slice(1))("holds the ads of %s with their own skills, in order", (region) => {
    const some = payloadForRegion(all, region);
    const expected = all.ids.flatMap((_, i) => (inRegion(all.regions[i]!, region) ? [i] : []));
    expect(some.ids).toEqual(expected.map((i) => all.ids[i]));
    expect(some.titles).toEqual(expected.map((i) => all.titles[i]));
    expect(some.languages).toEqual(expected.map((i) => all.languages[i]));
    const skillsOf = (p: typeof all, i: number) => [
      p.skillIndexes.slice(p.offsets[i], p.offsets[i + 1]),
      p.halfWeights.slice(p.offsets[i], p.offsets[i + 1]),
    ];
    expected.forEach((i, n) => expect(skillsOf(some, n)).toEqual(skillsOf(all, i)));
    expect(() => fieldPayloadSchema.parse(some)).not.toThrow();
    expect(payloadForRegion(all, region)).toBe(some);
  });

  it.each([0, 1, 3])("counts and lays out a region of %i ads", (ads) => {
    const few = spread(600);
    few.regions = few.ids.map((_, i) => (i < ads ? REGION_BITS["asia-pacific"] : 0));
    const some = payloadForRegion(few, "asia-pacific");
    const model = fieldModel(some, ["s0", "s1"]);
    const summary = summarize(some, model);
    expect(summary.live).toBe(ads);
    expect(summary.over + summary.short + summary.unscored).toBe(ads);
    const width = 358;
    const boxes = (["over", "one", "two", "more", "unscored"] as const).map((key, k) => ({
      key,
      left: 0,
      top: k * 100,
      width,
      height: 80,
    }));
    const frame = { width, height: 600, lineX: width, lineY: 80, dpr: 2, mode: "phone" as const };
    const sizes = blockSizes(model, frame, boxes);
    expect(Object.values(sizes).every(Number.isFinite)).toBe(true);
    const layout = layoutField(model, frame, boxes);
    expect(layout.x).toHaveLength(ads);
    expect([...layout.x, ...layout.y].every(Number.isFinite)).toBe(true);
  });

  it("filters 8,000 ads in a few milliseconds", () => {
    const payload = spread(8000);
    const times = Array.from({ length: 21 }, () => {
      // a new object each time, as the result is kept per payload
      const fresh = { ...payload };
      const start = performance.now();
      payloadForRegion(fresh, "europe");
      return performance.now() - start;
    }).sort((a, b) => a - b);
    console.log(`payloadForRegion, 8,000 ads, median ${times[10]!.toFixed(2)} ms`);
    expect(times[10]!).toBeLessThan(10);
  });
});
