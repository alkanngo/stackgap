import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldPayload } from "../contract/field";
import { blockSizes, layoutField, MASS_SHAPE, type Box, type Frame, type Mode } from "./layout";
import { ZONE } from "./model";
import {
  DURATION_MS,
  FieldRenderer,
  FLIGHT_DPR,
  MAX_STEP_MS,
  type Dots,
  type FieldColors,
} from "./renderer";
import { fieldModel } from "./summary";

/** One dot as painted: where, how opaque and in what colour. */
type Dot = { x: number; y: number; alpha: number; color: string };

/** A canvas that only remembers the dots on it, and how opaque each picture was laid on it. */
function canvas() {
  const dots: Dot[] = [];
  const pictures: number[] = [];
  let path: { x: number; y: number }[] = [];
  let [scale, left, top] = [1, 0, 0];
  const ctx = {
    setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
      [scale, left, top] = [a, e, f];
    },
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    clearRect: () => {
      dots.splice(0);
      pictures.splice(0);
    },
    beginPath: () => (path = []),
    moveTo: () => {},
    arc: (x: number, y: number) => path.push({ x, y }),
    fill(given?: { at: { x: number; y: number }[] }) {
      for (const at of given?.at ?? path) {
        dots.push({
          x: at.x * scale + left,
          y: at.y * scale + top,
          alpha: ctx.globalAlpha,
          color: ctx.fillStyle,
        });
      }
    },
    stroke: () => {},
    drawImage(source: { dots: Dot[] }, dx: number, dy: number) {
      pictures.push(ctx.globalAlpha);
      for (const d of source.dots) {
        dots.push({ ...d, x: d.x + dx, y: d.y + dy, alpha: d.alpha * ctx.globalAlpha });
      }
    },
  };
  return { dots, pictures, width: 0, height: 0, dataset: {}, getContext: () => ctx };
}

class Path {
  at: { x: number; y: number }[] = [];
  moveTo() {}
  arc(x: number, y: number) {
    this.at.push({ x, y });
  }
}

const colors: FieldColors = {
  near: "k",
  two: "g",
  more: "l",
  over: "o",
  quiet: "q",
  ink: "k",
  surface: "w",
};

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

const screens: { mode: Mode; width: number }[] = [
  { mode: "wide", width: 1216 },
  { mode: "phone", width: 358 },
];

function place(stack: string[], { mode, width }: (typeof screens)[number]) {
  const model = fieldModel(data, stack);
  const frame: Frame = {
    width,
    height: 4000,
    lineX: mode === "phone" ? width : width * 0.7,
    lineY: mode === "phone" ? 300 : undefined,
    dpr: 1,
    mode,
  };
  const box = (key: Box["key"], top: number): Box => {
    const made = { key, left: 0, top, width, height: 0 };
    made.height = blockSizes(model, frame, [made])[key as "one"]!;
    return made;
  };
  const boxes: Box[] =
    mode === "phone"
      ? [
          { ...box("over", 0), top: 300 - box("over", 0).height },
          box("one", 320),
          box("two", 700),
          box("more", 1400),
          box("unscored", 3000),
        ]
      : [
          {
            key: "mass",
            left: 0,
            top: 40,
            width: width * 0.7,
            height: (width * 0.7) / MASS_SHAPE.aspect,
          },
          box("unscored", 600),
        ];
  return { layout: layoutField(model, frame, boxes), zone: model.zone };
}

describe("a change on the canvas", () => {
  let now = 0;
  let next: ((time: number) => void) | null = null;

  beforeEach(() => {
    vi.stubGlobal("Path2D", Path);
    vi.stubGlobal("document", { createElement: () => canvas() });
    vi.stubGlobal("window", { setTimeout: (run: () => void) => (run(), 0) });
    vi.stubGlobal("performance", { now: () => now });
    vi.stubGlobal("requestAnimationFrame", (run: (time: number) => void) => ((next = run), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("clearTimeout", () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Runs a change from one stack to another, looking at the canvas every `every` ms. */
  function change(
    from: string[],
    to: string[],
    screen: (typeof screens)[number],
    look: (frame: { dots: Dots; painted: Dot[]; pictures: number[]; total: number }) => void,
    every = 16,
  ) {
    const surface = canvas();
    const field = new FieldRenderer(surface as unknown as HTMLCanvasElement);
    const snapshot = () => (surface as unknown as { snapshot: () => Dots }).snapshot();
    field.setColors(colors);
    const [before, after] = [place(from, screen), place(to, screen)];
    field.setLayout(before.layout, before.zone, false);
    let total = before.layout.pile.length;
    let landed = 0;
    field.setLayout(after.layout, after.zone, true, {
      onProgress: (tally) => (total = tally.total),
      onLand: () => landed++,
    });
    let frames = 0;
    for (now = 0; next; now += every, frames++) {
      look({ dots: snapshot(), painted: surface.dots, pictures: surface.pictures, total });
      const run: (time: number) => void = next;
      next = null;
      run(now);
    }
    expect(landed).toBe(1);
    return { surface, before: before.layout, after: after.layout, frames };
  }

  const changes = [
    { name: "adds", from: ["a", "b"], to: ["a", "b", "c"] },
    { name: "removes", from: ["a", "b", "c"], to: ["a", "b"] },
    { name: "adds hundreds", from: ["a"], to: ["a", "b", "c", "d", "e"] },
    { name: "starts from none", from: [], to: ["a", "b"] },
  ];

  it("draws a flight at twice the CSS size at most, and lands at the screen's density", () => {
    const surface = canvas();
    const field = new FieldRenderer(surface as unknown as HTMLCanvasElement);
    field.setColors(colors);
    const at = (stack: string[]) => {
      const placed = place(stack, screens[1]!);
      return { ...placed, layout: { ...placed.layout, dpr: 2.75 } };
    };
    const [before, after] = [at(["a", "b"]), at(["a", "b", "c"])];
    field.setLayout(before.layout, before.zone, false);
    field.setLayout(after.layout, after.zone, true);
    expect(surface.width).toBe(Math.round(after.layout.width * FLIGHT_DPR));
    for (now = 0; next; now += 16) {
      const run: (time: number) => void = next;
      next = null;
      run(now);
    }
    expect(surface.width).toBe(Math.round(after.layout.width * 2.75));
  });

  describe.each(screens)("in $mode", (screen) => {
    it.each(changes)("flies every dot that crosses almost level over the line, $name", (c) => {
      const paths = new Map<number, { x: number; y: number }[]>();
      const { before, after } = change(c.from, c.to, screen, ({ dots }) =>
        dots.group.forEach((group, i) => {
          if (group !== -3) return;
          const path = paths.get(i) ?? [];
          paths.set(i, path.concat({ x: dots.x[i]!, y: dots.y[i]! }));
        }),
      );
      expect(paths.size).toBe(Math.abs(after.pile.length - before.pile.length));
      for (const path of paths.values()) {
        const across = path.map((at) => (screen.mode === "phone" ? at.x : at.y));
        // two neighbours in the mass take one row of large matches: half a row apart at most
        expect(Math.max(...across) - Math.min(...across)).toBeLessThanOrEqual(after.step / 2 + 1);
      }
    });

    it.each(changes)("says the number of matches that have landed, $name", (c) => {
      const totals: number[] = [];
      const { after, before } = change(c.from, c.to, screen, ({ dots, total }) => {
        expect(total).toBe(dots.group.filter((group) => group === -1).length);
        totals.push(total);
      });
      expect(totals.at(-1)).toBeGreaterThanOrEqual(Math.min(before.pile.length, after.pile.length));
      // counted a few at a time, one way
      const up = after.pile.length > before.pile.length;
      expect(totals).toEqual([...totals].sort((a, b) => (up ? a - b : b - a)));
      expect(new Set(totals).size).toBeGreaterThan(5);
    });

    it.each(changes)("never fades one picture of the field into another, $name", (c) => {
      const { surface, after } = change(c.from, c.to, screen, ({ painted, pictures }) => {
        // the blocks and those that stay are solid pictures, only single dots come and go
        expect(pictures.every((alpha) => alpha === 1)).toBe(true);
        const fading = painted.filter((d) => d.alpha < 1 && d.color !== colors.over);
        expect(fading.length).toBeLessThan(painted.length / 4);
      });
      // and at the end every ad is drawn once and solid
      // one dot each, but for the rings of those on offer, which are two arcs
      const drawn = after.x.filter(Number.isFinite).length;
      expect(surface.dots).toHaveLength(drawn + after.ringed.size);
      expect(surface.dots.every((d) => d.alpha === 1)).toBe(true);
    });
  });

  it("takes between 1.0 and 1.4 seconds for a crossing", () => {
    expect(DURATION_MS).toBeGreaterThanOrEqual(1000);
    expect(DURATION_MS).toBeLessThanOrEqual(1400);
  });

  it("goes through every stage however long a frame takes", () => {
    const totals: number[] = [];
    // half a second between frames, as on a machine that can hardly keep up
    const { frames, before, after } = change(
      ["a", "b"],
      ["a", "b", "c"],
      screens[0]!,
      ({ total }) => totals.push(total),
      500,
    );
    expect(frames).toBeGreaterThanOrEqual(DURATION_MS / MAX_STEP_MS);
    // lit at the line first, before the first of them has landed
    expect(totals.slice(0, 3)).toEqual(Array(3).fill(before.pile.length));
    // counted a few at a time
    expect(new Set(totals).size).toBeGreaterThan(5);
    expect(totals.at(-1)).toBe(after.pile.length);
  });

  it("leaves the ads without a score where they are", () => {
    const zoneOf = (stack: string[]) => fieldModel(data, stack).zone;
    const quiet = zoneOf(["a"]).filter((zone) => zone === ZONE.unscored).length;
    change(["a", "b"], ["a", "b", "c"], screens[0]!, ({ painted }) =>
      expect(painted.filter((d) => d.color === colors.quiet && d.alpha === 1)).toHaveLength(
        // a dot each
        quiet,
      ),
    );
  });
});
