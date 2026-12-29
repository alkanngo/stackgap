import { describe, expect, it } from "vitest";
import type { FieldPayload } from "../contract/field";
import {
  flightPoint,
  GROUP_GAP,
  GROUP_MIN,
  layoutField,
  massShape,
  type Box,
  type Mode,
} from "./layout";
import { closers, restGroups } from "./model";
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

/** The boxes a page would measure: the mass with the pile beside it, the unscored under both. */
function boxes(width: number, mode: Mode): Box[] {
  const mass = width * 0.7 - 10;
  const height = mass / massShape(mode).aspect;
  return [
    { key: "mass", left: 0, top: 40, width: mass, height },
    { key: "over", left: width * 0.7, top: height * 0.6, width: width * 0.3, height: height * 0.4 },
    { key: "unscored", left: 0, top: height + 80, width, height: mode === "phone" ? 56 : 64 },
  ];
}

const place = (stack: string[], { width, dpr, mode }: (typeof screens)[number], ads = data) => {
  const model = fieldModel(ads, stack);
  const measured = boxes(width, mode);
  const frame = { width, height: 4000, lineX: width * 0.7, dpr, mode, newsHeight: 30 };
  return { model, measured, frame, layout: layoutField(model, frame, measured) };
};

const inside = (layout: { x: Float32Array; y: Float32Array }, i: number, box: Box) => {
  expect(layout.x[i]).toBeGreaterThan(box.left - 0.01);
  expect(layout.x[i]).toBeLessThan(box.left + box.width + 0.01);
  expect(layout.y[i]).toBeGreaterThan(box.top - 0.01);
  expect(layout.y[i]).toBeLessThan(box.top + box.height + 0.01);
};

describe.each(screens)("layout at $name", (screen) => {
  const layouts = stacks.map((stack) => place(stack, screen));

  it("gives every ad one dot inside its box, none on top of another", () => {
    for (const { model, measured, layout } of layouts) {
      const seen = new Set<string>();
      for (const group of layout.groups) {
        const key = group.key === "over" || group.key === "unscored" ? group.key : "mass";
        for (const i of group.ads) {
          inside(
            layout,
            i,
            measured.find((b) => b.key === key)!,
          );
          seen.add(`${layout.x[i]!.toFixed(1)} ${layout.y[i]!.toFixed(1)}`);
        }
      }
      expect(seen.size).toBe(model.n);
    }
  });

  it("draws the nearer the larger, one size to a group, and the matches largest", () => {
    const { model, layout } = place(["a", "b", "c"], screen);
    const rest = restGroups(model);
    const sizes = [rest.more, rest.two, rest.one, model.over].map((ads) => {
      const set = new Set(ads.map((i) => layout.size[i]!));
      expect(set.size).toBe(1);
      return [...set][0]!;
    });
    const mass = sizes.slice(0, 3);
    expect(mass).toEqual([...mass].sort((a, b) => a - b));
    expect(new Set(mass).size).toBe(3);
    // the matches are larger still, while there is room for them
    const few = place(["a", "b"], screen);
    expect(few.model.over.length).toBeGreaterThan(0);
    const near = restGroups(few.model).one[0]!;
    expect(few.layout.size[few.model.over[0]!]).toBeGreaterThan(few.layout.size[near]!);
    // one skill short is unmistakably larger than far off
    expect(sizes[2]! / sizes[0]!).toBeGreaterThan(1.6);
  });

  it("stands the groups against the line, the nearest last", () => {
    const { model, layout } = place(["a", "b"], screen);
    const rest = restGroups(model);
    const edge = (ads: number[]) => Math.max(...ads.map((i) => layout.x[i]!));
    expect(edge(rest.more)).toBeLessThan(edge(rest.two));
    expect(edge(rest.two)).toBeLessThan(edge(rest.one));
    expect(layout.lineX - edge(rest.one)).toBeLessThan(10 + 3 * layout.step);
  });

  it("repacks the ads over the line after every change, from the top and without a hole", () => {
    let before = layouts[2]!.layout;
    for (const stack of [
      ["a", "b", "c", "d", "e"],
      ["b", "c", "d", "e"],
      ["a", "b", "c", "d"],
      ["a", "b", "c"],
    ]) {
      const model = fieldModel(data, stack);
      const measured = boxes(screen.width, screen.mode);
      const next = layoutField(model, layouts[2]!.frame, measured, before);
      expect(model.over.length).toBeGreaterThan(0);
      const box = measured.find((b) => b.key === "over")!;
      const first = next.pile[0]!;
      expect(next.y[first]).toBeLessThan(box.top + 24);
      // row under row: each dot is right of the one before, or starts the row below it
      for (let k = 1; k < next.pile.length; k++) {
        const [was, is] = [next.pile[k - 1]!, next.pile[k]!];
        if (next.y[is] === next.y[was]) expect(next.x[is]).toBeGreaterThan(next.x[was]!);
        else {
          expect(next.y[is]).toBeGreaterThan(next.y[was]!);
          expect(next.x[is]).toBeCloseTo(next.x[first]!, 2);
        }
      }
      expect([...next.pile].sort()).toEqual([...model.over].sort());
      // those that stayed over keep their order
      const stayed = before.pile.filter((i) => next.pile.includes(i));
      expect(next.pile.slice(0, stayed.length)).toEqual(stayed);
      before = next;
    }
  });

  it.each([0, 1, 31, 57, 500, 2000])("holds a pile of %i, stepping down evenly", (n) => {
    const model = fieldModel(data, []);
    const over = Array.from({ length: n }, (_, i) => i);
    const zone = model.zone.slice();
    for (const i of over) zone[i] = 1;
    const measured = boxes(screen.width, screen.mode);
    const frame = place([], screen).frame;
    const layout = layoutField({ ...model, zone, over }, frame, measured);
    const box = measured.find((b) => b.key === "over")!;
    expect(layout.pile).toHaveLength(n);
    for (const i of over) inside(layout, i, box);
    expect(new Set(over.map((i) => layout.size[i])).size).toBe(n ? 1 : 0);
    expect(new Set(over.map((i) => `${layout.x[i]} ${layout.y[i]}`)).size).toBe(n);
  });
});

describe("the groups", () => {
  const model = fieldModel(data, ["a"]);
  const summary = summarize(data, model);

  it("count every live ad once", () => {
    const rest = restGroups(model);
    expect(rest.one.length + rest.two.length + rest.more.length).toBe(summary.short);
    expect(summary.over + summary.short + summary.unscored).toBe(summary.live);
  });

  it("put the next best skill first", () => {
    expect(summary.rows[0]!.moved).toBe(Math.max(...summary.rows.map((r) => r.moved)));
  });

  it("list the ads over the line by match, then skills matched, then as they came", () => {
    const many = fieldModel(data, ["a", "b", "c", "d"]);
    const keys = many.over.map((i) => [many.have[i]! / many.total[i]!, many.matched[i]!, i]);
    expect(keys.length).toBeGreaterThan(1);
    expect(keys).toEqual([...keys].sort((a, b) => b[0]! - a[0]! || b[1]! - a[1]! || a[2]! - b[2]!));
  });
});

describe("a flight", () => {
  const line = 700;
  const clear = 400;
  const along = (from: { x: number; y: number }, to: { x: number; y: number }) =>
    Array.from({ length: 101 }, (_, k) => flightPoint(from, to, line, clear, k / 100));

  it.each([
    ["from high in the mass to the pile", { x: 650, y: 100 }, { x: 900, y: 500 }],
    ["from far left and high", { x: 20, y: 40 }, { x: 720, y: 420 }],
    ["back from the pile into the mass", { x: 900, y: 500 }, { x: 650, y: 100 }],
  ])("never crosses the words beside the line, %s", (_, from, to) => {
    const path = along(from, to);
    for (const at of path) if (at.x > line + 0.01) expect(at.y).toBeGreaterThanOrEqual(clear);
    expect(path[0]).toEqual(from);
    expect(path.at(-1)!.x).toBeCloseTo(to.x);
    expect(path.at(-1)!.y).toBeCloseTo(to.y);
  });

  it("never crosses the words under the pile either", () => {
    const path = Array.from({ length: 101 }, (_, k) =>
      flightPoint({ x: 650, y: 800 }, { x: 900, y: 500 }, line, clear, k / 100, 600),
    );
    for (const at of path) if (at.x > line + 0.01) expect(at.y).toBeLessThanOrEqual(600);
    expect(path.at(-1)!.y).toBeCloseTo(500);
  });

  it("is straight where no words are in the way", () => {
    const path = along({ x: 600, y: 450 }, { x: 800, y: 500 });
    expect(path[50]).toEqual({ x: 700, y: 475 });
  });
});

describe("the ads a skill brings to one short of the line", () => {
  it.each(stacks.slice(0, 3))(
    "are those that one more skill then takes over, of %j",
    (...owned) => {
      const before = fieldModel(data, owned);
      for (const [skill, ads] of closers(data, before)) {
        const after = fieldModel(data, [...owned, data.skills[skill]!.slug]);
        const nearer = Array.from({ length: before.n }, (_, i) => i).filter(
          (i) =>
            before.zone[i] === 0 &&
            before.need[i]! > 1 &&
            after.zone[i] === 0 &&
            after.need[i] === 1,
        );
        expect(ads).toEqual(nearer);
      }
    },
  );
});

describe.each(screens)("sizes and newcomers at $name", (screen) => {
  it("keeps one size and pitch for each group in every state", () => {
    // no more ads than the fixed height holds however they divide; the page's own are checked in e2e
    const fewer = payload(1500);
    const seen = new Map<string, Set<string>>();
    // start, adds, an undo back and the empty stack
    for (const stack of [["a"], ["a", "b"], ["a", "b", "c"], ["a", "b"], []]) {
      const { model, layout } = place(stack, screen, fewer);
      const rest = restGroups(model);
      // the pile has its own test below, and on the page the e2e test
      for (const [name, ads] of Object.entries({ one: rest.one, two: rest.two, more: rest.more })) {
        if (ads.length === 0) continue;
        const sizes = seen.get(name) ?? new Set<string>();
        sizes.add(`${layout.size[ads[0]!]} ${layout.step.toFixed(3)}`);
        seen.set(name, sizes);
      }
    }
    for (const [name, sizes] of seen) expect([name, sizes.size]).toEqual([name, 1]);
  });

  it("packs the groups towards the line, the same gap apart", () => {
    const { model, layout, measured } = place(["a", "b"], screen, payload(1500));
    const rest = restGroups(model);
    const mass = measured.find((b) => b.key === "mass")!;
    const [more, two, one] = (["more", "two", "one"] as const).map((key) =>
      layout.groups.find((g) => g.key === key)!,
    );
    for (const ads of [rest.one, rest.two, rest.more]) expect(ads.length).toBeGreaterThan(0);
    // a group's area reaches the same way past its dots on both sides
    const reach = one!.right - (mass.left + mass.width);
    const gaps = [
      [two!, one!],
      [more!, two!],
    ].map(([far, near]) => near!.left - far!.right + 2 * reach);
    // and no nearer group takes less than its head needs
    const short = [one!, two!].map((g) =>
      Math.max(0, GROUP_MIN[screen.mode] - (g.right - g.left - 2 * reach)),
    );
    gaps.forEach((gap, k) => expect(gap).toBeCloseTo(GROUP_GAP[screen.mode] + short[k]!, 3));
    // what is over is left at the far side
    expect(more!.left + reach).toBeGreaterThan(mass.left);
  });

  it("shrinks every size by one factor only when the groups would not fit", () => {
    const roomy = place(["a", "b"], screen, payload(1500));
    const crowded = place(["a", "b"], screen, payload(12000));
    const sizes = (at: typeof roomy) => {
      const rest = restGroups(at.model);
      return [rest.more, rest.two, rest.one].map((ads) => at.layout.size[ads[0]!]!);
    };
    const mass = crowded.measured.find((b) => b.key === "mass")!;
    expect(crowded.layout.step).toBeLessThan(roomy.layout.step);
    for (const group of crowded.layout.groups.filter((g) => g.key !== "over")) {
      if (group.key === "unscored") continue;
      expect(group.left + 7).toBeGreaterThan(mass.left);
    }
    const factor = crowded.layout.step / roomy.layout.step;
    sizes(crowded).forEach((size, k) => {
      // to the nearest device pixel
      expect(Math.abs(size - Math.max(2, sizes(roomy)[k]! * factor))).toBeLessThanOrEqual(1);
    });
  });

  it("stands the newcomers as their own block until the next change", () => {
    const first = place(["a"], screen);
    const added = fieldModel(data, ["a", "b"]);
    const next = layoutField(added, first.frame, first.measured, first.layout);
    const old = new Set(first.model.over);
    const fresh = added.over.filter((i) => !old.has(i));
    expect(next.news).toBe(fresh.length);
    expect(fresh.length).toBeGreaterThan(0);
    const lowest = Math.max(...first.model.over.map((i) => next.y[i]!), 0);
    for (const i of fresh) expect(next.y[i]!).toBeGreaterThan(next.newsTop + 30);
    expect(next.newsTop).toBeGreaterThan(lowest);
    // the same model again, as on a resize, keeps the block; any other change merges it
    expect(layoutField(added, first.frame, first.measured, next).news).toBe(fresh.length);
    const back = layoutField(first.model, first.frame, first.measured, next);
    expect(back.news).toBe(0);
  });
});
