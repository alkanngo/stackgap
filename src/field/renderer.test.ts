import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldLayout } from "./layout";
import { ZONE } from "./model";
import { DURATION_MS, FADE_MS, FieldRenderer, MAX_STEP_MS, type FieldColors } from "./renderer";

/** One dot as painted: where, and how opaque. */
type Dot = { x: number; y: number; alpha: number };

/** A canvas that only remembers the dots on it, wherever they were drawn first. */
function canvas() {
  const dots: Dot[] = [];
  let path: { x: number; y: number }[] = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    clearRect: () => dots.splice(0),
    beginPath: () => (path = []),
    moveTo: () => {},
    arc: (x: number, y: number) => path.push({ x, y }),
    fill(given?: { at: { x: number; y: number }[] }) {
      for (const at of given?.at ?? path) dots.push({ ...at, alpha: ctx.globalAlpha });
    },
    stroke: () => {},
    drawImage(source: { dots: Dot[] }, dx: number, dy: number) {
      for (const d of source.dots) {
        dots.push({ x: d.x + dx, y: d.y + dy, alpha: d.alpha * ctx.globalAlpha });
      }
    },
  };
  return { dots, width: 0, height: 0, dataset: {}, getContext: () => ctx };
}

class Path {
  at: { x: number; y: number }[] = [];
  moveTo() {}
  arc(x: number, y: number) {
    this.at.push({ x, y });
  }
}

const layout = (places: [number, number, number][]): FieldLayout => ({
  width: 400,
  height: 300,
  lineX: 280,
  clear: 100,
  dpr: 1,
  mode: "wide",
  step: 10,
  groups: [],
  pile: [],
  rings: [],
  ringSize: 0,
  near: { x: 280, y: 40, n: 4 },
  of: {} as FieldLayout["of"],
  x: Float32Array.from(places, (p) => p[0]),
  y: Float32Array.from(places, (p) => p[1]),
  size: Uint8Array.from(places, (p) => p[2]),
  far: new Uint8Array(places.length),
  slot: new Int32Array(places.length).fill(-1),
});

const colors: FieldColors = {
  near: "k",
  two: "g",
  more: "l",
  over: "o",
  quiet: "q",
  ink: "k",
  surface: "w",
};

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

  it("draws every dot once and solid: added up in the fade, and one of each after it", () => {
    const screen = canvas();
    const field = new FieldRenderer(screen as unknown as HTMLCanvasElement);
    field.setColors(colors);
    // two ads over the line, three short of it
    const zone = Uint8Array.from([1, 1, 0, 0, 0].map((z) => (z ? ZONE.over : ZONE.short)));
    field.setLayout(
      layout([
        [300, 120, 12],
        [320, 120, 12],
        [260, 40, 5],
        [250, 40, 5],
        [240, 40, 5],
      ]),
      zone,
      false,
    );
    // one more crosses; the pile closes up and the mass moves a column
    const after = Uint8Array.from(zone);
    after[2] = ZONE.over;
    field.setLayout(
      layout([
        [295, 118, 10],
        [308, 118, 10],
        [321, 118, 10],
        [270, 40, 5],
        [260, 40, 5],
      ]),
      after,
      true,
    );
    let frames = 0;
    for (now = 0; next && now <= DURATION_MS + 50; now += 10, frames++) {
      // the two pictures of the fade make one field between them
      expect(screen.dots.reduce((sum, d) => sum + d.alpha, 0)).toBeCloseTo(5);
      if (now > FADE_MS + 10) {
        expect(screen.dots).toHaveLength(5);
        expect(screen.dots.every((d) => d.alpha === 1)).toBe(true);
      }
      const run: (time: number) => void = next;
      next = null;
      run(now);
    }
    expect(frames).toBeGreaterThan(50);
    expect(screen.dots).toHaveLength(5);
  });

  it("fills a place left empty by fading in there and out where the dot was", () => {
    const screen = canvas();
    const field = new FieldRenderer(screen as unknown as HTMLCanvasElement);
    field.setColors(colors);
    const zone = new Uint8Array(2).fill(ZONE.short);
    const at = (x: number, slot: number) => {
      const made = layout([
        [x, 40, 5],
        [100, 40, 5],
      ]);
      made.slot.set([slot, 0]);
      return made;
    };
    field.setLayout(at(200, 3), zone, false);
    field.setLayout(at(120, 1), zone, true);
    const seen = new Set<number>();
    for (now = 0; next && now <= DURATION_MS + 50; now += 50) {
      const moving = screen.dots.filter((d) => d.x !== 100);
      // never on the way between: at the old place and the new, which make one dot together
      for (const d of moving) expect([120, 200]).toContain(d.x);
      expect(moving.reduce((sum, d) => sum + d.alpha, 0)).toBeCloseTo(1);
      moving.forEach((d) => seen.add(d.x));
      const run: (time: number) => void = next;
      next = null;
      run(now);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([120, 200]);
  });

  it("takes between 1.0 and 1.4 seconds for a crossing", () => {
    expect(DURATION_MS).toBeGreaterThanOrEqual(1000);
    expect(DURATION_MS).toBeLessThanOrEqual(1400);
  });

  it("goes through every stage however long a frame takes", () => {
    const screen = canvas();
    const field = new FieldRenderer(screen as unknown as HTMLCanvasElement);
    field.setColors(colors);
    const places = Array.from({ length: 20 }, (_, k): [number, number, number] => [k * 8, 40, 5]);
    const zone = new Uint8Array(20).fill(ZONE.short);
    field.setLayout(layout(places), zone, false);
    const crossed: number[] = [];
    field.setLayout(
      layout(places.map(([x]) => [x + 300, 200, 8])),
      new Uint8Array(20).fill(ZONE.over),
      true,
      {
        onProgress: (tally) => {
          // those waiting to cross are not counted over it
          expect(tally.total).toBe(tally.crossed);
          crossed.push(tally.crossed);
        },
      },
    );
    // half a second between frames, as on a machine that can hardly keep up
    const there: number[] = [];
    let frames = 0;
    for (now = 0; next; now += 500, frames++) {
      const run: (time: number) => void = next;
      next = null;
      run(now);
      there.push(screen.dots.filter((d) => d.y === 200).length);
    }
    expect(frames).toBeGreaterThanOrEqual(DURATION_MS / MAX_STEP_MS);
    // together at the line first, lit, before the first of them flies
    expect(there.slice(0, 3)).toEqual([0, 0, 0]);
    expect(crossed.slice(0, 3)).toEqual([0, 0, 0]);
    // counted a few at a time
    expect(new Set(crossed).size).toBeGreaterThan(5);
    expect(crossed).toEqual([...crossed].sort((a, b) => a - b));
    expect(crossed.at(-1)).toBe(20);
  });

  it("sends those leaving back over the line before the page follows", () => {
    const screen = canvas();
    const field = new FieldRenderer(screen as unknown as HTMLCanvasElement);
    field.setColors(colors);
    const made = layout([
      [300, 120, 12],
      [320, 120, 12],
      [260, 40, 5],
    ]);
    made.pile.push(0, 1);
    field.setLayout(made, Uint8Array.from([ZONE.over, ZONE.over, ZONE.short]), false);
    const totals: number[] = [];
    let left = 0;
    expect(
      field.leave([1], {
        onProgress: (tally) => totals.push(tally.total),
        onLeft: () => left++,
      }),
    ).toBe(true);
    for (now = 0; next; now += 50) {
      expect(screen.dots).toHaveLength(3);
      const run: (time: number) => void = next;
      next = null;
      run(now);
    }
    expect(left).toBe(1);
    expect([totals[0], totals.at(-1)]).toEqual([2, 1]);
    // against the line again, where the nearest group stands
    expect(screen.dots.filter((d) => d.x < made.lineX)).toHaveLength(2);
  });
});
