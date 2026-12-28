import { describe, expect, it } from "vitest";
import type { FieldPayload } from "../contract/field";
import { boxShape, layoutField, type Box, type GroupKey, type Mode } from "./layout";
import { restGroups, type FieldModel } from "./model";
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

/** The boxes a page would measure: one under the other, each as wide and tall as its shape. */
function boxes(model: FieldModel, width: number, mode: Mode): Box[] {
  const rest = restGroups(model);
  const counts: [GroupKey, number][] = [
    ...model.rows.map((row, r): [GroupKey, number] => [`row${r}`, row.ads.length]),
    ["over", model.over.length],
    ["one", rest.one.length],
    ["two", rest.two.length],
    ["more", rest.more.length],
    ["unscored", rest.unscored.length],
  ];
  let top = 0;
  return counts
    .filter(([, n]) => n > 0)
    .map(([key, n]) => {
      const { cols, rows, pitch } = boxShape(key, n, mode);
      const wide = Math.min(width * 0.7, cols * pitch);
      const box = { key, left: 0, top, width: wide, height: (wide / cols) * rows };
      top += box.height + 20;
      return box;
    });
}

const place = (stack: string[], { width, dpr, mode }: (typeof screens)[number]) => {
  const model = fieldModel(data, stack);
  const measured = boxes(model, width, mode);
  const frame = { width, height: 4000, lineX: width * 0.7, dpr, mode };
  return { model, measured, frame, layout: layoutField(model, frame, measured) };
};

describe.each(screens)("layout at $name", (screen) => {
  const { dpr, mode } = screen;
  const layouts = stacks.map((stack) => place(stack, screen));

  it("gives every ad one dot inside its box, none on top of another", () => {
    for (const { model, measured, layout } of layouts) {
      const seen = new Set<string>();
      for (const group of layout.groups) {
        const box = measured.find((b) => b.key === group.key)!;
        for (const i of group.ads) {
          expect(layout.x[i]).toBeGreaterThan(box.left);
          expect(layout.x[i]).toBeLessThan(box.left + box.width);
          expect(layout.y[i]).toBeGreaterThan(box.top);
          expect(layout.y[i]).toBeLessThan(box.top + box.height + 0.01);
          seen.add(`${Math.round(layout.x[i]! * dpr)} ${Math.round(layout.y[i]! * dpr)}`);
        }
      }
      expect(seen.size).toBe(model.n);
    }
  });

  it("draws the far short denser, and one skill away as large as over the line", () => {
    const { model, layout } = place(["a", "b", "c", "d"], screen);
    const rest = restGroups(model);
    expect(layout.size[rest.more[0]!]).toBeLessThan(layout.size[model.rows[0]!.ads[0]!]!);
    // counts either side of the line compare by eye
    expect(layout.size[model.over[0]!]).toBe(layout.size[model.rows[0]!.ads[0]!]!);
  });

  it("repacks the ads over the line after every change, without a hole", () => {
    let before = layouts[2]!.layout;
    for (const stack of [
      ["a", "b", "c", "d", "e"],
      ["b", "c", "d", "e"],
      ["a", "b", "c", "d"],
      ["a", "b", "c"],
    ]) {
      const model = fieldModel(data, stack);
      const measured = boxes(model, screen.width, mode);
      const next = layoutField(model, layouts[2]!.frame, measured, before);
      expect(model.over.length).toBeGreaterThan(0);
      const box = measured.find((b) => b.key === "over")!;
      const { cols } = boxShape("over", model.over.length, mode);
      const p = box.width / cols;
      // the n-th dot of the pile stands in the n-th place of its box
      next.pile.forEach((i, k) => {
        expect(next.x[i]).toBeCloseTo(box.left + ((k % cols) + 0.5) * p, 2);
        expect(next.y[i]).toBeCloseTo(box.top + (Math.floor(k / cols) + 0.5) * p, 2);
      });
      expect([...next.pile].sort()).toEqual([...model.over].sort());
      // those that stayed over keep their order
      const stayed = before.pile.filter((i) => next.pile.includes(i));
      expect(next.pile.slice(0, stayed.length)).toEqual(stayed);
      before = next;
    }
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
