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
 * A change of layout in readable steps. Each ad that crosses the line goes level to it in its own
 * tone, takes the accent as it passes and drops into its slot. The others keep their places until
 * most have left, then the groups close their gaps. Every dot is drawn once and solid.
 */
const HOT_MS = 150;
const TRAVEL_MS = 400;
/** They leave one after another: a stream, which can be followed and counted. */
const STAGGER_MS = 700;
export const DURATION_MS = HOT_MS + STAGGER_MS + TRAVEL_MS;
const SLIDE_MS = 350;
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

type Move = {
  /** The dots that cross the line. */
  movers: number[];
  fromX: Float32Array;
  fromY: Float32Array;
  fromSize: Uint8Array;
  /** Those that stay short of the line, as they stood; and which of them have to close up. */
  picture: HTMLCanvasElement;
  closers: number[];
  /** When the groups close their gaps. */
  closeAt: number;
  /** Of each mover, what it looked like before it left. */
  was: Kind[];
  /** Of each mover: whether it is bound over the line, and the group it left or goes back to. */
  gaining: boolean[];
  group: number[];
  /** The dots over the line and in each group once all have landed, the movers not counted. */
  over: number;
  stay: [number, number, number];
  /** Dots of the pile that only shift within it. */
  drifters: number[];
  clock: Clock;
  duration: number;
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
    const movers: number[] = [];
    const drifters: number[] = [];
    const stayers: number[] = [];
    const closers: number[] = [];
    for (let i = 0; i < layout.x.length; i++) {
      const was = before.size[i] ? this.kind(before, beforeZone, i) : null;
      const is = layout.size[i] ? this.kind(layout, zone, i) : null;
      if (!is) continue;
      if (was && (zone[i] === ZONE.over) !== (beforeZone[i] === ZONE.over)) {
        movers.push(i);
        continue;
      }
      const moved =
        was !== is ||
        before.size[i] !== layout.size[i] ||
        Math.abs(fromX[i]! - layout.x[i]!) > 0.1 ||
        Math.abs(fromY[i]! - layout.y[i]!) > 0.1;
      // the pile's dots are few: each goes its own short way
      if (is === "over" && was === "over" && moved) {
        drifters.push(i);
        continue;
      }
      if (moved && was) closers.push(i);
      else stayers.push(i);
    }
    const crossing = new Set(movers);
    let over = 0;
    const stay: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < layout.x.length; i++) {
      if (zone[i] === ZONE.over) over++;
      else if (zone[i] === ZONE.short && layout.size[i] && !crossing.has(i))
        stay[layout.far[i]!]!++;
    }
    const closeAt = movers.length ? HOT_MS + STAGGER_MS + TRAVEL_MS / 2 : 0;
    const changed = drifters.length > 0 || closers.length > 0;
    const duration = movers.length || changed ? closeAt + SLIDE_MS : 0;
    if (!duration) {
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
    const picture = document.createElement("canvas");
    picture.width = w;
    picture.height = h;
    this.drawDots(picture.getContext("2d")!, stayers, layout, (i) => this.kind(layout, zone, i));
    this.move = {
      movers,
      gaining: movers.map((i) => zone[i] === ZONE.over),
      group: movers.map((i) => (zone[i] === ZONE.over ? before.far[i]! : layout.far[i]!)),
      was: movers.map((i) => this.kind(before, beforeZone, i)),
      over,
      stay,
      drifters,
      fromX: fromX.slice(),
      fromY: fromY.slice(),
      fromSize: before.size,
      picture,
      closers,
      closeAt,
      clock: clock(),
      duration,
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
    if (elapsed >= this.move!.duration) {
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

  /** How far the gaps have closed, from 0 to 1. */
  private closed(elapsed: number) {
    return ease(clamp((elapsed - this.move!.closeAt) / SLIDE_MS));
  }

  /** How far a mover has got, from 0 to 1; `k` is its place in the order of leaving. */
  private gone(elapsed: number, k: number) {
    const delay = HOT_MS + (STAGGER_MS * k) / Math.max(1, this.move!.movers.length);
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
    );
  }

  private positions() {
    const move = this.move!;
    const layout = this.layout!;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const { elapsed } = move.clock;
    const t = this.closed(elapsed);
    for (const i of [...move.closers, ...move.drifters]) {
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
    const t = this.closed(elapsed);
    ctx.drawImage(move.picture, 0, 0);
    const paths = new Map<Kind, Path2D>();
    const add = (i: number, x: number, y: number, size: number, kind: Kind) => {
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      this.dot(path as unknown as CanvasRenderingContext2D, x, y, size);
    };
    const between = (from: number, to: number, share: number) => from + (to - from) * share;
    for (const i of [...move.closers, ...move.drifters]) {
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
      // counted as it passes the line, neither sooner nor later
      const gaining = move.gaining[k]!;
      // the whole dot past it: no accent shows on the near side
      const r = between(move.fromSize[i]!, layout.size[i]!, share) / 2 / layout.dpr;
      const past = share > 0 && (gaining ? x - r >= layout.lineX : x + r <= layout.lineX);
      if (past) crossed++;
      if (gaining && !past) {
        total--;
        heads[move.group[k]!]!++;
      } else if (!gaining) {
        if (past) heads[move.group[k]!]!++;
        else total++;
      }
      // its own tone until it passes the line, orange from there on
      const kind =
        past === gaining ? (gaining ? "over" : this.kind(layout, this.zone, i)) : move.was[k]!;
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
  ) {
    const { dpr } = this.layout!;
    const paths = new Map<Kind, { path: Path2D; dots: number }>();
    const fill = (kind: Kind, path: Path2D) => {
      ctx.globalAlpha = faded && kind !== "over" ? 0.5 : 1;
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
