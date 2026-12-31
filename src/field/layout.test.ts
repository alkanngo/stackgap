import { describe, expect, it } from "vitest";
import { FULL_SKILLS } from "../lib/match/rank";
import type { FieldPayload } from "../contract/field";
import {
  BLOCKS,
  blockSizes,
  blockSlot,
  layoutField,
  mateOf,
  MASS_SHAPE,
  MATCH_CELLS,
  MATCH_COLUMNS,
  ROW_PITCH,
  type Box,
  type Frame,
  type Mode,
} from "./layout";
import { closers, restGroups, ZONE } from "./model";
import { fieldModel, summarize } from "./summary";

/** A deterministic field: hand-made input for the unit tests, never shown to anyone. */
function payload(ads: number): FieldPayload {
  const skills = [..."abcdefghijklmnopqrstuvwx"].map((slug) => ({
    slug,
    name: slug.toUpperCase(),
    category: "languages" as const,
  }));
  const out: FieldPayload = {
    v: 2,
    generatedAt: "2026-01-01T00:00:00.000Z",
    skills,
    ids: [],
    titles: [],
    companies: [],
    sources: [],
    workplaces: [],
    regions: [],
    languageCodes: [],
    languages: [],
    window: { days: 45, since: "2025-11-17T00:00:00Z", until: "2026-01-01T00:00:00Z" },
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
    out.regions.push(0);
    out.languages.push(-1);
    // as with real ads, most ask for three skills more than anyone here has
    // and one in twenty asks for the first two skills only
    const wanted =
      i % 20 === 0
        ? new Set([0, 1])
        : new Set(Array.from({ length: random(12) }, () => random(skills.length)));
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

/**
 * The boxes a page would measure, those without a score under everything. Beside the line: the
 * mass, and the room right of it that the matches' columns take. On a phone: the matches' rows over
 * the line, under it a block for each group, the nearest first.
 */
function boxes(model: ReturnType<typeof fieldModel>, width: number, mode: Mode): Box[] {
  const under = (keys: Box["key"][], from: number, beside: Box[] = []) => {
    const blocks: Box[] = keys.map((key) => ({ key, left: 0, top: 0, width, height: 0 }));
    const heights = blockSizes(model, frameOf(width, 1, mode), [...beside, ...blocks]);
    let top = from;
    for (const block of blocks) {
      block.top = top;
      block.height = heights[block.key as "one"]!;
      top += block.height + 30;
    }
    return blocks;
  };
  if (mode === "phone") {
    const over: Box = { key: "over", left: 0, top: 20, width, height: 0 };
    over.height = blockSizes(model, frameOf(width, 1, mode), [over]).over!;
    over.top = 130 - over.height;
    return [over, ...under([...BLOCKS, "unscored"], 140)];
  }
  const mass = width * 0.7;
  const height = mass / MASS_SHAPE.aspect;
  const field: Box = { key: "mass", left: 0, top: 40, width: mass, height };
  return [field, ...under(["unscored"], 40 + height + 30, [field])];
}

const frameOf = (width: number, dpr: number, mode: Mode): Frame => ({
  width,
  height: 4000,
  lineX: mode === "phone" ? width : width * 0.7,
  lineY: mode === "phone" ? 130 : undefined,
  dpr,
  mode,
});

const place = (stack: string[], { width, dpr, mode }: (typeof screens)[number], ads = data) => {
  const model = fieldModel(ads, stack);
  const measured = boxes(model, width, mode);
  const frame = frameOf(width, dpr, mode);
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
        const own = screen.mode === "phone" || group.key === "unscored";
        const key = own ? group.key : "mass";
        const box = measured.find((b) => b.key === key)!;
        // beside the line the matches stand right of the mass, on its rows
        const room =
          screen.mode !== "phone" && group.key === "over"
            ? {
                ...box,
                left: layout.lineX,
                width: blockSizes(model, frameOf(screen.width, 1, screen.mode), measured).match!,
              }
            : box;
        for (const i of group.ads) {
          inside(layout, i, room);
          seen.add(`${layout.x[i]!.toFixed(1)} ${layout.y[i]!.toFixed(1)}`);
        }
      }
      expect(seen.size).toBe(model.n);
    }
  });

  it("sizes the dots by distance, on one grid: a match twice, one further off two thirds, the unscored half", () => {
    const { model, layout } = place(["a", "b", "c"], screen);
    const rest = restGroups(model);
    const near = [...rest.two, ...rest.one];
    expect(new Set(near.map((i) => layout.size[i])).size).toBe(1);
    // further off: a smaller dot, on rows half as many again
    expect(new Set(rest.more.map((i) => layout.size[i])).size).toBe(1);
    expect(layout.size[rest.more[0]!]! / layout.size[near[0]!]!).toBeLessThan(0.8);
    expect(layout.grain.more.lines).toBe(Math.floor(layout.lines * 1.5));
    // without a score: the smallest, on rows up to twice as many, at least 10/3px apart
    expect(new Set(rest.unscored.map((i) => layout.size[i])).size).toBe(1);
    expect(layout.size[rest.unscored[0]!]!).toBeLessThan(layout.size[rest.more[0]!]!);
    expect(layout.grain.unscored.lines).toBe(
      Math.min(layout.lines * 2, Math.floor((layout.step * layout.lines * 3) / 10)),
    );
    for (const [key, ads] of Object.entries({ more: rest.more, two: rest.two, one: rest.one })) {
      const { pitch } = layout.grain[key as "one"];
      const columns = [...new Set(ads.map((i) => layout.x[i]!))].sort((a, b) => a - b);
      for (let k = 1; k < columns.length; k++) {
        expect(columns[k]! - columns[k - 1]!).toBeCloseTo(pitch, 3);
      }
      const rows = [...new Set(ads.map((i) => layout.y[i]!))].sort((a, b) => a - b);
      for (let k = 1; k < rows.length; k++) {
        expect(rows[k]! - rows[k - 1]!).toBeCloseTo(pitch, 3);
      }
    }
    // a match is two cells by two of the same grid: twice the dot on twice the pitch
    const few = place(["a", "b"], screen);
    expect(few.model.over.length).toBeGreaterThan(0);
    const next = restGroups(few.model).one[0]!;
    const { cells } = few.layout.mate;
    expect(few.layout.size[few.model.over[0]!]).toBe(cells * few.layout.size[next]!);
    const pile = few.layout.pile;
    const along = screen.mode === "phone" ? few.layout.x : few.layout.y;
    const gaps = [...new Set(pile.map((i) => along[i]!))].sort((a, b) => a - b);
    for (let k = 1; k < gaps.length; k++) {
      expect(gaps[k]! - gaps[k - 1]!).toBeCloseTo(cells * few.layout.step, 3);
    }
  });

  it("draws a match large while the matches fit so, else as large as any ad", () => {
    const { layout } = place(["a", "b"], screen);
    const { lines, step, dot, mode } = layout;
    const room = Math.floor(lines / 2) * (mode === "phone" ? 8 : MATCH_COLUMNS / MATCH_CELLS);
    expect(mateOf(mode, lines, step, dot, room)).toMatchObject({ cells: 2, pitch: 2 * step });
    expect(mateOf(mode, lines, step, dot, room + 1)).toMatchObject({ cells: 1, pitch: step });
  });

  it("stands the groups by their nearness to the line, the nearest next to it", () => {
    const { model, layout, measured } = place(["a", "b"], screen);
    const rest = restGroups(model);
    const xs = (ads: number[]) => ads.map((i) => layout.x[i]!);
    const ys = (ads: number[]) => ads.map((i) => layout.y[i]!);
    if (screen.mode === "phone") {
      expect(Math.max(...ys(rest.one))).toBeLessThan(Math.min(...ys(rest.two)));
      expect(Math.max(...ys(rest.two))).toBeLessThan(Math.min(...ys(rest.more)));
      expect(Math.max(...ys(rest.more))).toBeLessThan(Math.min(...ys(rest.unscored)));
      // under the line, every block from edge to edge, on dots that can be told apart
      expect(Math.min(...ys(rest.one))).toBeGreaterThan(layout.lineY!);
      expect(Math.min(...xs(rest.more))).toBeLessThan(layout.step);
      expect(screen.width - Math.max(...xs(rest.more))).toBeLessThan(layout.step);
      expect(layout.step).toBeGreaterThanOrEqual(7);
      expect(layout.step).toBeLessThan(8);
      return;
    }
    const mass = measured.find((b) => b.key === "mass")!;
    expect(Math.max(...xs(rest.more))).toBeLessThan(Math.min(...xs(rest.two)));
    expect(Math.max(...xs(rest.two))).toBeLessThan(Math.min(...xs(rest.one)));
    expect(layout.lineX - Math.max(...xs(rest.one))).toBeLessThan(10 + layout.step);
    // no indent: the farthest starts at the box's edge, and those without a score lie under all
    expect(Math.min(...xs(rest.more)) - mass.left).toBeLessThan(layout.step);
    expect(Math.min(...ys(rest.unscored))).toBeGreaterThan(Math.max(...ys(rest.more)));
    expect(Math.min(...xs(rest.unscored)) - mass.left).toBeLessThan(layout.step);
    // the matches against the line from the other side, on the mass's rows
    expect(Math.min(...xs(model.over)) - layout.lineX).toBeLessThan(10 + layout.step);
    const top = (ads: number[], pitch: number) => Math.min(...ys(ads)) - pitch / 2;
    expect(top(model.over, layout.mate.pitch)).toBeCloseTo(
      top(rest.more, layout.grain.more.pitch),
      3,
    );
  });

  /** Of a match, along its column (row) and outwards from the line. */
  const cell = (layout: ReturnType<typeof layoutField>, i: number) =>
    screen.mode === "phone"
      ? { along: layout.x[i]!, out: -layout.y[i]! }
      : { along: layout.y[i]!, out: layout.x[i]! };

  it("repacks the ads over the line after every change, from the line out and without a hole", () => {
    let before = layouts[2]!.layout;
    for (const stack of [
      ["a", "b", "c", "d", "e"],
      ["b", "c", "d", "e"],
      ["a", "b", "c", "d"],
      ["a", "b", "c"],
    ]) {
      const model = fieldModel(data, stack);
      const measured = boxes(model, screen.width, screen.mode);
      const next = layoutField(model, layouts[2]!.frame, measured, before);
      expect(model.over.length).toBeGreaterThan(0);
      const first = cell(next, next.pile[0]!);
      // against the line
      if (screen.mode === "phone") {
        expect(next.lineY! + first.out).toBeGreaterThan(0);
        expect(next.lineY! + first.out).toBeLessThan(10 + next.step);
      } else {
        expect(first.out - next.lineX).toBeLessThan(10 + next.step);
      }
      // each dot follows the one before, or starts the next column (row) out
      for (let k = 1; k < next.pile.length; k++) {
        const [was, is] = [cell(next, next.pile[k - 1]!), cell(next, next.pile[k]!)];
        if (Math.abs(is.out - was.out) < 0.01) {
          expect(is.along - was.along).toBeCloseTo(next.mate.pitch, 2);
        } else {
          expect(is.out - was.out).toBeCloseTo(next.mate.pitch, 2);
          expect(is.along).toBeCloseTo(first.along, 2);
        }
      }
      expect([...next.pile].sort()).toEqual([...model.over].sort());
      // those that stayed over keep their place in the order, but for those that fill one left
      const stayed = before.pile.filter((i) => next.pile.includes(i));
      const elsewhere = stayed.filter((i) => next.pile.indexOf(i) !== before.pile.indexOf(i));
      expect(elsewhere.length).toBeLessThanOrEqual(before.pile.length - stayed.length);
      before = next;
    }
  });

  it.each([0, 1, 31, 57, 500, 2000])("holds a pile of %i, stepping down evenly", (n) => {
    const model = fieldModel(data, []);
    const over = Array.from({ length: n }, (_, i) => i);
    const zone = model.zone.slice();
    for (const i of over) zone[i] = 1;
    const piled = { ...model, zone, over };
    const measured = boxes(piled, screen.width, screen.mode);
    const frame = place([], screen).frame;
    const layout = layoutField(piled, frame, measured);
    expect(layout.pile).toHaveLength(n);
    const sizes = blockSizes(piled, frame, measured);
    for (const i of over) {
      if (screen.mode === "phone")
        inside(
          layout,
          i,
          measured.find((b) => b.key === "over")!,
        );
      else {
        // within the room the page is told to make right of the line, on the mass's rows
        expect(layout.x[i]!).toBeGreaterThan(layout.lineX);
        expect(layout.x[i]!).toBeLessThan(layout.lineX + sizes.match!);
        expect(layout.y[i]!).toBeLessThan(40 + layout.lines * layout.step);
      }
    }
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
    // a wider stack than above: one skill alone takes no ad naming four or more over the line
    const { rows } = summarize(data, fieldModel(data, ["a", "b", "c"]));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0]!.moved).toBe(Math.max(...rows.map((r) => r.moved)));
  });

  it("list the matches naming four skills or more first, each group by match, then weight", () => {
    const many = fieldModel(data, ["a", "b", "c", "d"]);
    const keys = many.over.map((i) => [
      Number(many.skillCount[i]! >= FULL_SKILLS),
      many.have[i]! / many.total[i]!,
      many.have[i]!,
      i,
    ]);
    expect(keys.length).toBeGreaterThan(1);
    expect(keys).toEqual(
      [...keys].sort((a, b) => b[0]! - a[0]! || b[1]! - a[1]! || b[2]! - a[2]! || a[3]! - b[3]!),
    );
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
            before.skillCount[i]! >= FULL_SKILLS &&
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
  it("keeps one size and pitch in every state", () => {
    const seen = new Set<string>();
    // start, adds, an undo back and the empty stack
    for (const stack of [["a"], ["a", "b"], ["a", "b", "c"], ["a", "b"], []]) {
      const { model, layout } = place(stack, screen);
      const rest = restGroups(model);
      for (const key of BLOCKS) {
        for (const i of rest[key]) seen.add(`${key} ${layout.size[i]} ${layout.step.toFixed(3)}`);
      }
    }
    // one size for each group, on one grid
    expect([...seen]).toHaveLength(BLOCKS.length);
  });
});

describe.each(screens.filter((s) => s.mode === "phone"))("the blocks at $name", (screen) => {
  // whatever a step or a reset does to the split, what stands under the field stays where it is
  it("take the same height however the ads are split over them", () => {
    const blocks: Box[] = BLOCKS.map((key) => ({
      key,
      left: 0,
      top: 0,
      width: screen.width,
      height: 0,
    }));
    const model = fieldModel(data, ["a"]);
    const cols = Math.floor(screen.width / ROW_PITCH);
    const tall = new Set<string>();
    const splits = new Set<string>();
    // skills from none to all, and the same ads dealt out by hand: each way ragged differently
    for (const stack of [...stacks, ["b"], ["c", "d"], ["a", "b", "c", "d", "e"]]) {
      const split = fieldModel(data, stack);
      const heights = blockSizes(split, frameOf(screen.width, 1, "phone"), blocks);
      splits.add(BLOCKS.map((key) => restGroups(split)[key].length).join());
      tall.add(
        [...BLOCKS, "slack" as const].reduce((sum, key) => sum + heights[key]!, 0).toFixed(3),
      );
      expect(heights.slack).toBeGreaterThanOrEqual(0);
    }
    for (const rest of [0, 1, cols - 1]) {
      // one ad over a full row in every block: the most rows a split can need
      // the same ads with a score, as any stack leaves them: the nearest two blocks ragged, the
      // farthest all the others
      const need = model.need.slice();
      const zone = model.zone.slice();
      let at = 0;
      for (let i = 0; i < model.n; i++) {
        if (zone[i] === ZONE.unscored) continue;
        zone[i] = ZONE.short;
        need[i] = at < cols + 1 + rest ? 1 : at < 2 * (cols + 1 + rest) ? 2 : 3;
        at++;
      }
      const heights = blockSizes(
        { ...model, need, zone },
        frameOf(screen.width, 1, "phone"),
        blocks,
      );
      tall.add(
        [...BLOCKS, "slack" as const].reduce((sum, key) => sum + heights[key]!, 0).toFixed(3),
      );
      expect(heights.slack).toBeGreaterThanOrEqual(0);
    }
    expect(splits.size).toBeGreaterThan(4);
    expect([...tall]).toHaveLength(1);
  });
});

describe.each(screens.filter((s) => s.mode !== "phone"))("the mass at $name", (screen) => {
  it("leaves the same gap between the groups", () => {
    const { layout, measured } = place(["a", "b"], screen);
    const [more, two, one] = (["more", "two", "one"] as const).map((key) =>
      layout.groups.find((g) => g.key === key)!,
    );
    const mass = measured.find((b) => b.key === "mass")!;
    // a group's area reaches the same way past its dots on both sides
    const reach = one!.right - (mass.left + mass.width);
    expect(one!.left - two!.right + 2 * reach).toBeCloseTo(two!.left - more!.right + 2 * reach, 3);
  });
});

describe.each(screens)("a change at $name", (screen) => {
  it("leaves every group solid from the line, so that it changes at its far edge only", () => {
    // an add, another, an undo, a removal, and from nothing to a first skill
    let before = place(["a", "b"], screen).layout;
    for (const stack of [
      ["a", "b", "c"],
      ["a", "b", "c", "d"],
      ["a", "b", "c"],
      ["b", "c"],
      [],
      ["a"],
    ]) {
      const next = fieldModel(data, stack);
      const { frame, measured } = place(stack, screen);
      const layout = layoutField(next, frame, measured, before);
      const is = restGroups(next);
      const at = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
      for (const key of BLOCKS) {
        // its places are the first ones, each taken once
        expect(new Set(is[key].map((i) => at(layout.x[i]!, layout.y[i]!)))).toEqual(
          new Set(
            is[key].map((_, k) => {
              const place = blockSlot(layout, layout.blocks[key], k, key);
              return at(Math.fround(place.x), Math.fround(place.y));
            }),
          ),
        );
      }
      before = layout;
    }
  });
});

describe.each([...screens, { name: "768", width: 736, dpr: 2, mode: "phone" as Mode }])(
  "the rings at $name",
  (screen) => {
    it.each([[["a", "b"]], [["a"]], [["b"]], [["c"]], [["a", "c"]]])(
      "fill the first places of their group, by the line, for the stack %j",
      (stack) => {
        const { model, measured, frame } = place(stack, screen);
        for (const skill of ["a", "b", "c", "d"].filter((slug) => !stack.includes(slug))) {
          const next = fieldModel(data, [...stack, skill]);
          const promised = next.over.filter((i) => !model.over.includes(i));
          const offered = layoutField(model, { ...frame, offered: promised }, measured);
          for (const key of ["one", "two", "more"] as const) {
            const order = offered.order[key];
            const rings = order.filter((i) => offered.ringed.has(i));
            expect(order.slice(0, rings.length)).toEqual(rings);
            // and each stands at the place of its number: no hole among them
            rings.forEach((i, k) => {
              const at = blockSlot(offered, offered.blocks[key], k, key);
              expect([offered.x[i], offered.y[i]]).toEqual([Math.fround(at.x), Math.fround(at.y)]);
            });
          }
          for (const i of promised) {
            if (screen.mode === "phone") expect(offered.y[i]!).toBeGreaterThan(offered.lineY!);
            else expect(offered.x[i]!).toBeLessThan(offered.lineX);
          }
        }
      },
    );
  },
);
