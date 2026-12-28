import { describe, expect, it } from "vitest";
import type { FieldPayload } from "../contract/field";
import { layoutField, MODES, THICK, type Mode } from "./layout";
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
const screens: { name: string; width: number; dpr: number; mode: Mode }[] = [
  { name: "320", width: 288, dpr: 2, mode: "phone" },
  { name: "390", width: 358, dpr: 3, mode: "phone" },
  { name: "900", width: 828, dpr: 1, mode: "tablet" },
  { name: "1440", width: 1216, dpr: 1, mode: "wide" },
];

const place = (stack: string[], { width, dpr, mode }: (typeof screens)[number]) => {
  const model = fieldModel(data, stack);
  return { model, layout: layoutField(model, { width, dpr, mode }) };
};

describe.each(screens)("layout at $name", (screen) => {
  const { width, dpr } = screen;
  const layouts = stacks.map((stack) => place(stack, screen));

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
    for (const { model, layout } of layouts) {
      for (let i = 0; i < model.n; i++) {
        if (model.zone[i] === ZONE.unscored) expect(layout.y[i]).toBeGreaterThan(layout.main);
        else {
          expect(layout.y[i]).toBeLessThan(layout.main);
          expect(layout.x[i]! > width * MODES[screen.mode].line).toBe(model.zone[i] === ZONE.over);
        }
      }
    }
  });

  it("keeps the dot size while most ads are short, and only shrinks it to fit", () => {
    const [none, one, three, all] = layouts.map((l) => l.layout.pitch);
    expect(one).toBe(none);
    expect(three).toBeLessThanOrEqual(none!);
    expect(all).toBeLessThanOrEqual(none!);
  });

  it("ends where the masses end", () => {
    for (const { model, layout } of layouts) {
      const lowest = Math.max(
        ...model.zone
          .keys()
          .filter((i) => model.zone[i] !== ZONE.unscored)
          .map((i) => layout.y[i]!),
      );
      // on a phone the column at the right also holds up to three titles under the block
      const titles =
        screen.mode === "phone"
          ? layout.overBottom(0) + 76 + Math.min(3, model.over.length) * 56
          : 0;
      expect(layout.main - Math.max(lowest, titles)).toBeLessThan(24);
    }
  });

  it("pushes those over the line outwards in their dot row, newcomers at the line", () => {
    const { layout } = layouts[2]!;
    const more = fieldModel(data, ["a", "b", "c", "d"]);
    const next = layoutField(more, { width, dpr, mode: screen.mode }, layout);
    expect(next.overRows.flat().sort()).toEqual([...more.over].sort());
    layout.overRows.forEach((row, r) => {
      const stay = row.filter((i) => more.zone[i] === ZONE.over);
      expect(next.overRows[r]!.slice(next.overRows[r]!.length - stay.length)).toEqual(stay);
    });
    const lengths = next.overRows.map((row) => row.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(2);
  });
});

it("builds the block over the line as tall as a bar, growing outwards", () => {
  const { model, layout } = place(["a", "b", "c"], screens[3]!);
  const first = layout.overRows.map((row) => [layout.x[row[0]!], layout.y[row[0]!]]);
  expect(model.over.length).toBeGreaterThan(THICK);
  expect(new Set(first.map(([x]) => x)).size).toBe(1);
  expect(layout.x[layout.overRows[0]![1]!]).toBeGreaterThan(first[0]![0]!);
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
