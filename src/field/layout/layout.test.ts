import { describe, expect, it } from "vitest";
import { createFieldIndex, nextBestSkill, scoreAll } from "../../lib/match";
import { buildModel, ZONE, zoneCounts } from "../model";
import { syntheticPayload } from "../test-payload";
import { SWARM_MIN_REACH, SWARM_REACH } from "./beeswarm";
import { LAYOUTS, LINE_AT, type FieldLayout, type Variant } from "./index";

const payload = syntheticPayload(4500);
const index = createFieldIndex(payload);
const modelFor = (slugs: string[]) => {
  const owned = new Set(slugs);
  return buildModel(payload, index, scoreAll(index, owned), owned);
};
const stacks = {
  none: [],
  some: ["s0", "s1", "s2", "s3"],
  all: payload.skills.map((s) => s.slug),
};
// the field's size inside a 320 px, a 390 px and a 1440 px window
const sizes = {
  "320": [288, 480],
  "390": [358, 480],
  "1440": [1216, 576],
} as const;

/** The closest any two dots come, as a share of the room their two sizes need. */
function tightest({ x, y, size }: FieldLayout): number {
  const cell = 16;
  const cells = new Map<string, number[]>();
  let worst = Infinity;
  for (let i = 0; i < x.length; i++) {
    const cx = Math.floor(x[i]! / cell);
    const cy = Math.floor(y[i]! / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
          // squares are apart when they are apart on either axis
          const apart = Math.max(Math.abs(x[i]! - x[j]!), Math.abs(y[i]! - y[j]!));
          worst = Math.min(worst, apart / ((size[i]! + size[j]!) / 2));
        }
      }
    }
    const key = `${cx},${cy}`;
    cells.set(key, [...(cells.get(key) ?? []), i]);
  }
  return worst;
}

describe.each(Object.keys(LAYOUTS) as Variant[])("%s layout", (variant) => {
  describe.each(Object.entries(sizes))("at %s", (_, [width, height]) => {
    it.each(Object.entries(stacks))("with %s of the skills", (_, slugs) => {
      const model = modelFor(slugs);
      const layout = LAYOUTS[variant](model, width, height);
      const again = LAYOUTS[variant](model, width, height);
      expect(again).toEqual(layout);

      expect(layout.x).toHaveLength(4500);
      expect(tightest(layout)).toBeGreaterThanOrEqual(1);
      const lineX = width * LINE_AT;
      let outside = 0;
      let wrongSide = 0;
      for (let i = 0; i < model.n; i++) {
        const half = layout.size[i]! / 2;
        const [x, y] = [layout.x[i]!, layout.y[i]!];
        if (!(half > 0 && x - half >= 0 && x + half <= width)) outside++;
        if (!(y - half >= 0 && y + half <= height)) outside++;
        if (model.zone[i] === ZONE.over ? x - half <= lineX : x + half >= lineX) wrongSide++;
      }
      expect({ outside, wrongSide }).toEqual({ outside: 0, wrongSide: 0 });
    });
  });
});

describe("beeswarm", () => {
  it.each(Object.values(sizes))("keeps every dot near its own match (%i wide)", (width, height) => {
    const model = modelFor(stacks.some);
    const { x, pitch } = LAYOUTS.swarm(model, width, height);
    const reach = Math.max(width * SWARM_REACH, SWARM_MIN_REACH);
    let furthest = 0;
    for (let i = 0; i < model.n; i++) {
      if (model.zone[i] === ZONE.unscored) continue;
      const own = (model.have[i]! / model.total[i]!) * width;
      furthest = Math.max(furthest, Math.abs(x[i]! - own));
    }
    // a dot at the line itself is also pushed off it by the gap and half a column
    expect(furthest).toBeLessThanOrEqual(reach + 3 * Math.max(pitch, 4));
  });
});

describe("lattice", () => {
  it("counts every scored ad in exactly one column", () => {
    const model = modelFor(stacks.some);
    const { notes } = LAYOUTS.lattice(model, 1216, 576);
    const columns = notes.flatMap((n) =>
      n.kind === "count" && n.id.startsWith("step") ? [n.value] : [],
    );
    const { over, short } = zoneCounts(model);
    expect(columns).toHaveLength(10);
    expect(columns.reduce((a, b) => a + b)).toBe(over + short);
    expect(columns.slice(7).reduce((a, b) => a + b)).toBe(over);
  });
});

describe("queue", () => {
  it("leads with the next best skill and counts what it would move", () => {
    const owned = new Set(stacks.some);
    const model = modelFor(stacks.some);
    const best = nextBestSkill(index, owned)!;
    expect(payload.skills[model.lanes[0]!.skill]!.slug).toBe(best.slug);
    expect(model.lanes[0]!.ads).toHaveLength(best.adsMoved);
  });

  it("puts each one-skill-short ad in one lane", () => {
    const model = modelFor(stacks.some);
    const placed = model.lanes.flatMap((lane) => lane.ads).sort((a, b) => a - b);
    const oneShort = [...model.need.keys()].filter((i) => model.need[i] === 1);
    expect(placed).toEqual(oneShort);
  });
});
