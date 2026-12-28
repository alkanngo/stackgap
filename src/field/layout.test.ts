import { describe, expect, it } from "vitest";
import type { FieldPayload } from "../contract/field";
import { GEOMETRY, layoutField, LINE_AT } from "./layout";
import { restGroups, ZONE } from "./model";
import { fieldModel, summarize } from "./summary";

/** A deterministic field: hand-made input for the unit tests, never shown to anyone. */
function payload(ads: number): FieldPayload {
  const skills = ["a", "b", "c", "d", "e", "f", "g", "h"].map((slug) => ({
    slug,
    name: slug.toUpperCase(),
    category: "languages" as const,
  }));
  const out: FieldPayload = {
    v: 1,
    generatedAt: "2026-01-01T00:00:00.000Z",
    skills,
    ids: [],
    titles: [],
    companies: [],
    sources: [],
    workplaces: [],
    offsets: [0],
    skillIndexes: [],
    halfWeights: [],
  };
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  for (let i = 0; i < ads; i++) {
    out.ids.push(`greenhouse:${i}`);
    out.titles.push(`Ad ${i}`);
    out.companies.push("Company");
    out.sources.push(1);
    out.workplaces.push(0);
    const wanted = new Set(Array.from({ length: random(6) }, () => random(skills.length)));
    for (const skill of wanted) {
      out.skillIndexes.push(skill);
      out.halfWeights.push(([4, 3, 2] as const)[random(3)]!);
    }
    out.offsets.push(out.skillIndexes.length);
  }
  return out;
}

const data = payload(3800);
const stacks = [[], ["a"], ["a", "b", "c"], ["a", "b", "c", "d", "e", "f", "g", "h"]];
const screens = [
  { name: "320", width: 288, dpr: 2, narrow: true },
  { name: "390", width: 358, dpr: 3, narrow: true },
  { name: "1440", width: 1216, dpr: 1, narrow: false },
];

describe.each(screens)("layout at $name", ({ width, dpr, narrow }) => {
  const layouts = stacks.map((stack) => {
    const model = fieldModel(data, stack);
    return { model, layout: layoutField(model, width, dpr, narrow) };
  });

  it("gives every ad one dot inside the field, none on top of another", () => {
    for (const { model, layout } of layouts) {
      const seen = new Set<string>();
      for (let i = 0; i < model.n; i++) {
        const x = Math.round(layout.x[i]! * dpr);
        const y = Math.round(layout.y[i]! * dpr);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width * dpr);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(layout.height * dpr);
        seen.add(`${x} ${y}`);
      }
      expect(seen.size).toBe(model.n);
      expect(layout.dot).toBeLessThan(layout.pitch);
    }
  });

  it("puts ads over the line right of it, scored short ones left, unscored below", () => {
    const main = GEOMETRY[narrow ? "narrow" : "wide"].main;
    for (const { model, layout } of layouts) {
      for (let i = 0; i < model.n; i++) {
        if (model.zone[i] === ZONE.unscored) expect(layout.y[i]).toBeGreaterThan(main);
        else {
          expect(layout.y[i]).toBeLessThan(main);
          expect(layout.x[i]! > width * LINE_AT).toBe(model.zone[i] === ZONE.over);
        }
      }
    }
  });

  it("keeps the dot size while most ads are short, and only shrinks it to fit", () => {
    const [none, one, three, all] = layouts.map((l) => l.layout.pitch);
    expect(one).toBe(none);
    // most ads over the line: the narrow column there has to hold them all
    expect(three).toBeLessThanOrEqual(none!);
    expect(all).toBeLessThanOrEqual(three!);
  });
});

describe("the groups", () => {
  const model = fieldModel(data, ["a"]);
  const summary = summarize(data, model);

  it("count every live ad once", () => {
    const rest = restGroups(model);
    const drawn = model.rows.reduce((n, row) => n + row.ads.length, 0);
    expect(drawn + rest.one.length + rest.two.length + rest.more.length).toBe(summary.short);
    expect(summary.over + summary.short + summary.unscored).toBe(summary.live);
  });

  it("put the next best skill first and draw no ad in two rows", () => {
    expect(summary.rows[0]!.moved).toBe(Math.max(...summary.rows.map((r) => r.moved)));
    const drawn = model.rows.flatMap((row) => row.ads);
    expect(new Set(drawn).size).toBe(drawn.length);
    for (const row of summary.rows) expect(row.drawn).toBeLessThanOrEqual(row.moved);
  });

  it("list the ads over the line best first", () => {
    const shares = model.over.map((i) => model.have[i]! / model.total[i]!);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
  });
});
