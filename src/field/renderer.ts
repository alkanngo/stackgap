import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import { flightPoint, type FieldLayout } from "./layout";
import { ZONE } from "./model";

export type FieldColors = {
  /** One skill short, two, three or more. */
  near: string;
  two: string;
  more: string;
  over: string;
  /** Without a score. */
  quiet: string;
  ink: string;
  surface: string;
};

/*
 * A change of layout is one movement. Only the ads that change group travel: each leaves in its
 * turn, and one that crosses the line goes level to it in its own tone, takes the accent as it
 * passes and drops into its place. Meanwhile a group whose edge moves slides as one block, and the
 * few places left empty are filled quietly: a dot fades in there as it fades out at the ragged
 * end. A ring stands where each ad on its way over the line will come to rest.
 */
const HOT_MS = 150;
const TRAVEL_MS = 500;
/** They leave one after another: a stream, which can be followed and counted. */
const STAGGER_MS = 650;
export const DURATION_MS = HOT_MS + STAGGER_MS + TRAVEL_MS;
/**
 * The most one frame moves the animation on. On a slow machine a change takes longer and is still
 * seen step by step: with the wall clock, one long frame would jump from the dots at rest to the
 * dots landed, past the lighting up, the flight and the count.
 */
export const MAX_STEP_MS = 70;
const BATCH = 250;
const FIRST_PARTS = 4;
/** After landing, newcomers stand out this long: larger, then as the rest. */
export const PULSE_MS = 1500;
const PULSE_EDGE_MS = 250;
const PULSE = 0.3;

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

type Kind = "near" | "two" | "more" | "over" | "quiet";

/**
 * What the dots on screen add up to while some are crossing: how many are over the line, how many
 * stand in each group short of it (one skill, two, more), and how many of the crossing ones have
 * passed it.
 */
export type Tally = { total: number; heads: [number, number, number]; crossed: number };

export type Listeners = {
  /** While dots are crossing the line. */
  onProgress?: (tally: Tally) => void;
  /** The dots are where they belong. */
  onLand?: () => void;
};

/** Time as an animation sees it: from its first frame, no more than a step a frame. */
type Clock = { elapsed: number; last: number | null };

const clock = (): Clock => ({ elapsed: 0, last: null });

function tickTo(at: Clock, time: number) {
  if (at.last !== null) at.elapsed += Math.min(MAX_STEP_MS, Math.max(0, time - at.last));
  at.last = time;
  return at.elapsed;
}

/** Where an ad counts: over the line, a group short of it (0 one skill, 1 two, 2 more), or no score. */
const OVER = -1;
const UNSCORED = -2;

type Move = {
  /** The ads that change group, in the order they leave. */
  movers: number[];
  /** When each of them leaves, from 0 to 1 of the stagger. */
  turn: number[];
  from: Int8Array;
  to: Int8Array;
  /** Of each mover, what it looked like before it left. */
  was: Kind[];
  fromX: Float32Array;
  fromY: Float32Array;
  fromSize: Uint8Array;
  /** Those whose place is elsewhere though their group is the same, and their place in it too: a
   * block's slide. */
  sliders: number[];
  /** Those given another place in their group: an empty one filled, which fades and does not fly. */
  faders: number[];
  /** Where those on their way over the line will rest. */
  goals: { x: number; y: number; size: number }[];
  /** The rest, which stand still. */
  picture: HTMLCanvasElement;
  /** How many stand in each group and over the line, the movers not counted. */
  over: number;
  stay: [number, number, number];
  clock: Clock;
};

/** Every dot as it is drawn just now, for tests. */
export type Dots = {
  x: number[];
  y: number[];
  group: number[];
  /** Of the dots, not of the ads: whether each is right of the line or left of it. */
  lineX: number;
  /** On a phone the line lies across, and over it is over. */
  lineY?: number;
};

/**
 * Draws a layout of dots on a 2D canvas and takes them to the next one. No
 * framework: give it a canvas, tell it about colours and layouts.
 */
export class FieldRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private layout: FieldLayout | null = null;
  private zone: Uint8Array = new Uint8Array(0);
  private later = 0;
  private selected = -1;
  private hovered = -1;
  private colors: FieldColors | null = null;
  private move: Move | null = null;
  private frame = 0;
  private index: HitIndex | null = null;
  private listeners: Listeners = {};
  /** The ads the latest change moved, and how much larger they are drawn just now. */
  private marked: readonly number[] = [];
  private swell = 0;
  private pulse = 0;
  private pulseTimer = 0;
  /** The ads a skill under the pointer would move, or none. */
  private preview: readonly number[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    this.ctx = ctx;
    (canvas as HTMLCanvasElement & { snapshot?: () => Dots | null }).snapshot = () =>
      this.snapshot();
  }

  private snapshot(): Dots | null {
    const layout = this.layout;
    if (!layout) return null;
    const { x, y } = this.move ? this.positions() : layout;
    return {
      // without a dot on the page, no place
      x: Array.from(x, (at, i) => (layout.size[i] ? at : -1)),
      y: Array.from(y, (at, i) => (layout.size[i] ? at : -1)),
      group: Array.from(this.zone, (zone, i) =>
        zone === ZONE.over ? OVER : zone === ZONE.unscored ? UNSCORED : layout.far[i]!,
      ),
      lineX: layout.lineX,
      lineY: layout.lineY,
    };
  }

  setColors(colors: FieldColors) {
    this.colors = colors;
    this.finish();
    this.draw();
  }

  /** Sets `ads` apart for a moment: once for each change, so the same list again does nothing. */
  setMarked(ads: readonly number[], moving = true) {
    if (ads === this.marked) return;
    this.stopPulse();
    this.marked = ads;
    if (ads.length) this.startPulse(moving);
    if (!this.move && !this.later) this.draw();
  }

  private stopPulse() {
    cancelAnimationFrame(this.pulse);
    clearTimeout(this.pulseTimer);
    this.stand(0);
  }

  /** How much larger the marked dots are; the canvas says for how long they stand out. */
  private stand(swell: number, standing = false) {
    this.swell = swell;
    if (standing) this.canvas.dataset.standing = "";
    else delete this.canvas.dataset.standing;
  }

  private startPulse(moving: boolean) {
    if (!moving) {
      this.stand(PULSE, true);
      this.pulseTimer = window.setTimeout(() => {
        this.stand(0);
        if (!this.move) this.draw();
      }, PULSE_MS);
      return;
    }
    this.stand(0, true);
    const since = clock();
    const tick = (time: number) => {
      const elapsed = tickTo(since, time);
      const edge = Math.min(elapsed, PULSE_MS - elapsed) / PULSE_EDGE_MS;
      const swell = PULSE * clamp(edge);
      if (swell !== this.swell) {
        this.stand(swell, true);
        if (!this.move && !this.later) this.draw();
      }
      if (elapsed < PULSE_MS) this.pulse = requestAnimationFrame(tick);
      else this.stand(0);
    };
    this.pulse = requestAnimationFrame(tick);
  }

  setPreview(ads: readonly number[]) {
    if (ads === this.preview) return;
    this.preview = ads;
    if (!this.move && !this.later) this.draw();
  }

  /**
   * Show `layout`, moving there if asked and possible. `onLand` runs when the
   * dots have arrived (at once without motion). Safe to call mid-move: dots in
   * the air carry on from where they are.
   */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean, listeners: Listeners = {}) {
    const before = this.layout;
    const beforeZone = this.zone;
    const can =
      animate &&
      before !== null &&
      before.x.length === layout.x.length &&
      before.width === layout.width &&
      before.dpr === layout.dpr;
    // where everything is now: the last layout, or mid-air
    const now = this.move ? this.positions() : null;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.later = 0;
    this.frame = 0;
    this.move = null;
    this.listeners = listeners;
    this.layout = layout;
    this.zone = zone;
    this.index = null;

    const w = Math.round(layout.width * layout.dpr);
    const h = Math.round(layout.height * layout.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (!before && this.colors) {
      this.drawInParts();
      return;
    }
    if (!can || !this.colors) {
      this.draw();
      this.finish();
      return;
    }

    const fromX = now?.x ?? before.x;
    const fromY = now?.y ?? before.y;
    const group = (at: FieldLayout, zones: Uint8Array, i: number) =>
      zones[i] === ZONE.over ? OVER : zones[i] === ZONE.unscored ? UNSCORED : at.far[i]!;
    const movers: number[] = [];
    const sliders: number[] = [];
    const faders: number[] = [];
    const stayers: number[] = [];
    const heapAt = new Map(before.pile.map((i, k) => [i, k]));
    const newHeapAt = new Map(layout.pile.map((i, k) => [i, k]));
    const from = new Int8Array(layout.x.length);
    const to = new Int8Array(layout.x.length);
    let over = 0;
    const stay: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < layout.x.length; i++) {
      from[i] = group(before, beforeZone, i);
      to[i] = group(layout, zone, i);
      if (!layout.size[i]) continue;
      if (before.size[i] && from[i] !== to[i]) {
        movers.push(i);
        continue;
      }
      if (to[i] === OVER) over++;
      else if (to[i]! >= 0) stay[to[i]!]!++;
      const moved =
        before.size[i] !== layout.size[i] ||
        Math.abs(fromX[i]! - layout.x[i]!) > 0.1 ||
        Math.abs(fromY[i]! - layout.y[i]!) > 0.1;
      // another place in the group, and not only the group's: the same size tells a zoom apart
      const replaced =
        before.size[i] === layout.size[i] &&
        (to[i] === OVER ? heapAt.get(i) !== newHeapAt.get(i) : before.slot[i] !== layout.slot[i]);
      if (moved && before.size[i]) (replaced ? faders : sliders).push(i);
      else stayers.push(i);
    }
    if (!movers.length && !sliders.length && !faders.length) {
      this.draw();
      this.finish();
      return;
    }
    // row by row from the top, and in a row the nearest to the line first: a stream
    movers.sort(
      (a, b) =>
        fromY[a]! - fromY[b]! ||
        Math.abs(fromX[a]! - layout.lineX) - Math.abs(fromX[b]! - layout.lineX),
    );
    // those that cross the line leave one after another over the whole stagger, however few, so
    // that the total counts in a stream; the rest do the same among themselves
    const crosses = (i: number) => from[i] === OVER || to[i] === OVER;
    const counted = [movers.filter(crosses).length, movers.filter((i) => !crosses(i)).length];
    const taken = [0, 0];
    const turn = movers.map((i) => {
      const kind = crosses(i) ? 0 : 1;
      return taken[kind]!++ / Math.max(1, counted[kind]!);
    });
    const picture = document.createElement("canvas");
    picture.width = w;
    picture.height = h;
    this.drawDots(picture.getContext("2d")!, stayers, layout, (i) => this.kind(layout, zone, i));
    this.move = {
      movers,
      turn,
      from,
      to,
      was: movers.map((i) => this.kind(before, beforeZone, i)),
      over,
      stay,
      sliders,
      faders,
      goals: movers
        .filter((i) => to[i] === OVER)
        .map((i) => ({ x: layout.x[i]!, y: layout.y[i]!, size: layout.size[i]! })),
      fromX: fromX.slice(),
      fromY: fromY.slice(),
      fromSize: before.size,
      picture,
      clock: clock(),
    };
    this.paint(0);
    this.frame = requestAnimationFrame(this.step);
  }

  setSelected(i: number) {
    // every dot is drawn again, so only for a change
    if (i === this.selected) return;
    this.selected = i;
    if (!this.move && !this.later) this.draw();
  }

  /** The dot under the pointer, marked more lightly than the chosen one, which keeps its ring. */
  setHover(i: number) {
    if (i === this.hovered) return;
    this.hovered = i;
    if (!this.move && !this.later) this.draw();
  }

  /** The layout on screen. */
  get current() {
    return this.layout;
  }

  hitTest(x: number, y: number, radius: number): number {
    if (!this.layout) return -1;
    this.index ??= buildHitIndex(this.layout.x, this.layout.y);
    return this.index.nearest(x, y, radius);
  }

  neighbour(from: number, direction: Direction): number {
    return this.layout ? neighbour(this.layout.x, this.layout.y, from, direction) : from;
  }

  destroy() {
    this.stopPulse();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.frame = 0;
    this.move = null;
    this.listeners = {};
  }

  private finish() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.later = 0;
    this.frame = 0;
    this.move = null;
    const { onLand } = this.listeners;
    this.listeners = {};
    onLand?.();
  }

  private readonly step = (time: number) => {
    const elapsed = tickTo(this.move!.clock, time);
    if (elapsed >= DURATION_MS) {
      this.move = null;
      this.draw();
      this.finish();
      return;
    }
    this.paint(elapsed);
    this.frame = requestAnimationFrame(this.step);
  };

  private kind(layout: FieldLayout, zone: Uint8Array, i: number): Kind {
    if (zone[i] === ZONE.unscored) return "quiet";
    if (zone[i] === ZONE.over) return "over";
    return (["near", "two", "more"] as const)[layout.far[i]!]!;
  }

  /** How far the blocks have slid, from 0 to 1. */
  private slid(elapsed: number) {
    return ease(clamp((elapsed - HOT_MS) / (STAGGER_MS + TRAVEL_MS)));
  }

  /** How far a mover has got, from 0 to 1; `k` is its place in the order of leaving. */
  private gone(elapsed: number, k: number) {
    const delay = HOT_MS + STAGGER_MS * this.move!.turn[k]!;
    return clamp((elapsed - delay) / TRAVEL_MS);
  }

  /** Where the mover `i` is, `share` of its way. */
  private flown(i: number, share: number) {
    const move = this.move!;
    const layout = this.layout!;
    return flightPoint(
      { x: move.fromX[i]!, y: move.fromY[i]! },
      { x: layout.x[i]!, y: layout.y[i]! },
      layout.lineX,
      layout.clear,
      share,
      layout.floor,
      layout.lineY,
    );
  }

  private positions() {
    const move = this.move!;
    const layout = this.layout!;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const { elapsed } = move.clock;
    const t = this.slid(elapsed);
    for (const i of move.faders) {
      if (t >= 0.5) continue;
      x[i] = move.fromX[i]!;
      y[i] = move.fromY[i]!;
    }
    for (const i of move.sliders) {
      x[i] = move.fromX[i]! + (x[i]! - move.fromX[i]!) * t;
      y[i] = move.fromY[i]! + (y[i]! - move.fromY[i]!) * t;
    }
    move.movers.forEach((i, k) => {
      const at = this.flown(i, ease(this.gone(elapsed, k)));
      x[i] = at.x;
      y[i] = at.y;
    });
    return { x, y };
  }

  private dot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
    const { dpr } = this.layout!;
    ctx.moveTo(x * dpr + size / 2, y * dpr);
    ctx.arc(x * dpr, y * dpr, size / 2, 0, Math.PI * 2);
  }

  private paint(elapsed: number) {
    const { ctx } = this;
    const layout = this.layout!;
    const move = this.move!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const t = this.slid(elapsed);
    ctx.drawImage(move.picture, 0, 0);
    const paths = new Map<Kind, Path2D>();
    const add = (i: number, x: number, y: number, size: number, kind: Kind) => {
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      this.dot(path as unknown as CanvasRenderingContext2D, x, y, size);
    };
    const between = (from: number, to: number, share: number) => from + (to - from) * share;
    this.drawRings(move.goals);
    this.drawRings(layout.rings.map((at) => ({ ...at, size: layout.ringSize })));
    for (const [at, alpha] of [
      [{ x: move.fromX, y: move.fromY }, 1 - t],
      [layout, t],
    ] as const) {
      const dots = { x: at.x, y: at.y, size: layout.size };
      const kind = (i: number) => this.kind(layout, this.zone, i);
      this.drawDots(ctx, move.faders, dots, kind, false, alpha);
    }
    for (const i of move.sliders) {
      add(
        i,
        between(move.fromX[i]!, layout.x[i]!, t),
        between(move.fromY[i]!, layout.y[i]!, t),
        between(move.fromSize[i]!, layout.size[i]!, t),
        this.kind(layout, this.zone, i),
      );
    }
    let crossed = 0;
    const heads: [number, number, number] = [...move.stay];
    let total = move.over;
    move.movers.forEach((i, k) => {
      const share = ease(this.gone(elapsed, k));
      const { x, y } = this.flown(i, share);
      const from = move.from[i]!;
      const to = move.to[i]!;
      const r = between(move.fromSize[i]!, layout.size[i]!, share) / 2 / layout.dpr;
      // counted anew as it passes the line, the whole dot, so that no accent shows on the near
      // side; between two groups short of it, halfway. Across the line that lies, over is up
      const { lineY } = layout;
      const beyond = lineY === undefined ? x - r >= layout.lineX : y + r <= lineY;
      const short = lineY === undefined ? x + r <= layout.lineX : y - r >= lineY;
      const past = share > 0 && (to === OVER ? beyond : from === OVER ? short : share >= 0.5);
      const at = past ? to : from;
      if (past && (to === OVER || from === OVER)) crossed++;
      if (at === OVER) total++;
      else if (at >= 0) heads[at]!++;
      // its own tone until then
      const kind = past ? this.kind(layout, this.zone, i) : move.was[k]!;
      add(i, x, y, between(move.fromSize[i]!, layout.size[i]!, share), kind);
    });
    for (const [kind, path] of paths) {
      ctx.fillStyle = this.colors![kind];
      ctx.fill(path);
    }
    if (move.movers.length) {
      this.listeners.onProgress?.({ total, heads, crossed });
      // for tests: written after the listener, so that the page has caught up when this is seen
      this.canvas.dataset.crossed = String(crossed);
    }
  }

  /** The first paint: the dots a quarter at a time, each in a task of its own, so none is long. */
  private drawInParts(part = 0) {
    if (part === 0) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const count = this.layout!.x.length;
    const from = Math.ceil((count * part) / FIRST_PARTS);
    this.drawRange(from, Math.ceil((count * (part + 1)) / FIRST_PARTS));
    this.later = window.setTimeout(() => {
      if (part + 2 < FIRST_PARTS) return this.drawInParts(part + 1);
      this.drawRange(Math.ceil((count * (part + 1)) / FIRST_PARTS), count);
      this.later = 0;
      this.draw();
      this.finish();
    });
  }

  private draw() {
    if (!this.layout || !this.colors) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const preview = this.preview.filter((i) => this.layout!.size[i]);
    this.drawRings(this.layout.rings.map((at) => ({ ...at, size: this.layout!.ringSize })));
    // with a skill under the pointer the rest of the mass steps back
    this.drawRange(0, this.layout.x.length, preview.length > 0);
    this.drawPreview(preview);
    this.drawRing();
  }

  private drawRange(from: number, to: number, faded = false) {
    const layout = this.layout!;
    const ads = Array.from({ length: to - from }, (_, k) => from + k);
    let at = layout;
    if (this.swell) {
      const size = layout.size.slice();
      for (const i of this.marked) size[i] = Math.min(255, size[i]! * (1 + this.swell));
      at = { ...layout, size };
    }
    this.drawDots(this.ctx, ads, at, (i) => this.kind(layout, this.zone, i), faded);
  }

  /**
   * One path per colour, filled a few hundred dots at a time: that costs far less than a stamp per
   * dot, and a third less than a path of thousands of arcs.
   */
  private drawDots(
    ctx: CanvasRenderingContext2D,
    ads: readonly number[],
    at: { x: Float32Array; y: Float32Array; size: Uint8Array },
    kindOf: (i: number) => Kind,
    faded = false,
    alpha = 1,
  ) {
    const { dpr } = this.layout!;
    const paths = new Map<Kind, { path: Path2D; dots: number }>();
    const fill = (kind: Kind, path: Path2D) => {
      ctx.globalAlpha = faded && kind !== "over" ? alpha / 2 : alpha;
      ctx.fillStyle = this.colors![kind];
      ctx.fill(path);
      ctx.globalAlpha = 1;
    };
    for (const i of ads) {
      const dot = at.size[i]!;
      // an ad without a box on the page is not drawn
      if (!dot) continue;
      const kind = kindOf(i);
      let batch = paths.get(kind);
      if (!batch) paths.set(kind, (batch = { path: new Path2D(), dots: 0 }));
      // where the grid puts it, not on whole pixels: the steps stay even
      const x = at.x[i]! * dpr;
      const y = at.y[i]! * dpr;
      batch.path.moveTo(x + dot / 2, y);
      batch.path.arc(x, y, dot / 2, 0, Math.PI * 2);
      if (++batch.dots === BATCH) {
        fill(kind, batch.path);
        paths.set(kind, { path: new Path2D(), dots: 0 });
      }
    }
    for (const [kind, batch] of paths) fill(kind, batch.path);
  }

  /** Empty places in the pile, where ads would land. */
  private drawRings(rings: readonly { x: number; y: number; size: number }[]) {
    if (rings.length === 0) return;
    const { ctx } = this;
    const { dpr } = this.layout!;
    const width = Math.max(1, 1.25 * dpr);
    const path = new Path2D();
    for (const { x, y, size } of rings) {
      const r = (size - width) / 2;
      path.moveTo(x * dpr + r, y * dpr);
      path.arc(x * dpr, y * dpr, r, 0, Math.PI * 2);
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = this.colors!.over;
    ctx.stroke(path);
  }

  private drawPreview(ads: readonly number[]) {
    if (ads.length === 0) return;
    const { ctx } = this;
    const layout = this.layout!;
    const path = new Path2D();
    for (const i of ads) {
      this.dot(
        path as unknown as CanvasRenderingContext2D,
        layout.x[i]!,
        layout.y[i]!,
        layout.size[i]! + 2 * layout.dpr,
      );
    }
    ctx.fillStyle = this.colors!.ink;
    ctx.fill(path);
  }

  private drawRing() {
    const { colors } = this;
    if (this.hovered !== this.selected) {
      this.circle(this.hovered, 3, [[1, colors!.ink]]);
    }
    this.circle(this.selected, 4, [
      [5, colors!.surface],
      [2, colors!.ink],
    ]);
  }

  private circle(i: number, away: number, strokes: readonly (readonly [number, string])[]) {
    const { ctx } = this;
    const layout = this.layout!;
    const { dpr } = layout;
    if (i < 0 || i >= layout.x.length || !layout.size[i]) return;
    for (const [width, color] of strokes) {
      ctx.beginPath();
      ctx.arc(
        layout.x[i]! * dpr,
        layout.y[i]! * dpr,
        layout.size[i]! / 2 + away * dpr,
        0,
        Math.PI * 2,
      );
      ctx.lineWidth = width * dpr;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
}
