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
 * A change of layout in readable steps. The ads that cross the line first take the accent where
 * they stand, then fly to their new places, growing on the way. Each group of the mass moves as
 * one: its new picture slides a short way into place. No dot of the mass travels on its own, so
 * nothing scatters, and every dot is drawn once and solid in every frame.
 */
const HOT_MS = 150;
const TRAVEL_MS = 450;
const STAGGER_MS = 300;
export const DURATION_MS = HOT_MS + STAGGER_MS + TRAVEL_MS;
const SLIDE_MS = 350;
/** The farthest a block slides, in grid steps. */
const SLIDE_STEPS = 6;
/**
 * The most one frame moves the animation on. On a slow machine a change takes longer and is still
 * seen step by step: with the wall clock, one long frame would jump from the dots at rest to the
 * dots landed, past the lighting up, the flight and the count.
 */
export const MAX_STEP_MS = 50;
const BATCH = 250;
const FIRST_PARTS = 4;
/** After landing, newcomers stand out this long: larger, then as the rest. */
export const PULSE_MS = 1500;
const PULSE_EDGE_MS = 250;
const PULSE = 0.3;
/** How much larger a dot is at the middle of its way. */
const SWELL = { phone: 0.7, tablet: 0.4, wide: 0.3 };

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

const KINDS = ["near", "two", "more", "over", "quiet"] as const;
type Kind = (typeof KINDS)[number];

export type Listeners = {
  /** The share of the flying dots that have arrived, from 0 to 1. */
  onProgress?: (share: number) => void;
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

/** One group's new picture, and how far its block has still to come. */
type Layer = { picture: HTMLCanvasElement; shift: number };

type Move = {
  /** The dots that cross the line. */
  movers: number[];
  fromX: Float32Array;
  fromY: Float32Array;
  fromSize: Uint8Array;
  layers: Layer[];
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
    const stayed: { to: number[]; changed: boolean; was: number; is: number }[] = [];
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
      // the pile's dots are few and large: each goes its own short way
      if (is === "over" && was === "over" && moved) {
        drifters.push(i);
        continue;
      }
      const layer = (stayed[KINDS.indexOf(is)] ??= { to: [], changed: false, was: 0, is: 0 });
      layer.to.push(i);
      layer.changed ||= moved;
      layer.is = Math.max(layer.is, layout.x[i]!);
      if (was === is) layer.was = Math.max(layer.was, fromX[i]!);
    }
    const changed = drifters.length > 0 || stayed.some((layer) => layer?.changed);
    const duration = movers.length ? DURATION_MS : changed ? SLIDE_MS : 0;
    if (!duration) {
      this.draw();
      this.finish();
      return;
    }
    // the nearest to the line leave first
    movers.sort((a, b) => Math.abs(fromX[a]! - layout.lineX) - Math.abs(fromX[b]! - layout.lineX));
    const far = SLIDE_STEPS * layout.step;
    const layers = stayed.filter(Boolean).map(({ to, was, is }): Layer => {
      const picture = document.createElement("canvas");
      picture.width = w;
      picture.height = h;
      this.drawDots(picture.getContext("2d")!, to, layout, (i) => this.kind(layout, zone, i));
      const dx = was && is ? is - was : 0;
      return { picture, shift: Math.abs(dx) <= far ? dx : 0 };
    });
    this.move = {
      movers,
      drifters,
      fromX: fromX.slice(),
      fromY: fromY.slice(),
      fromSize: before.size,
      layers,
      clock: clock(),
      duration,
    };
    if (movers.length) this.listeners.onProgress?.(0);
    this.paint(0);
    this.frame = requestAnimationFrame(this.step);
  }

  setSelected(i: number) {
    // every dot is drawn again, so only for a change
    if (i === this.selected) return;
    this.selected = i;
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
    const { onProgress, onLand } = this.listeners;
    this.listeners = {};
    onProgress?.(1);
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
    );
  }

  private positions() {
    const move = this.move!;
    const layout = this.layout!;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const { elapsed } = move.clock;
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
    // closing up
    const t = ease(clamp(elapsed / SLIDE_MS));
    for (const { picture, shift } of move.layers) {
      ctx.drawImage(picture, -shift * layout.dpr * (1 - t), 0);
    }
    const paths = new Map<Kind, Path2D>();
    const add = (i: number, x: number, y: number, size: number) => {
      // at once in the colour of where it is bound
      const kind = this.kind(layout, this.zone, i);
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      this.dot(path as unknown as CanvasRenderingContext2D, x, y, size);
    };
    const between = (from: number, to: number, share: number) => from + (to - from) * share;
    for (const i of move.drifters) {
      add(
        i,
        between(move.fromX[i]!, layout.x[i]!, t),
        between(move.fromY[i]!, layout.y[i]!, t),
        between(move.fromSize[i]!, layout.size[i]!, t),
      );
    }
    let arrived = 0;
    move.movers.forEach((i, k) => {
      const raw = this.gone(elapsed, k);
      const share = ease(raw);
      if (raw === 1) arrived++;
      const { x, y } = this.flown(i, share);
      const swell = 1 + SWELL[layout.mode] * Math.sin(Math.PI * share);
      add(i, x, y, between(move.fromSize[i]!, layout.size[i]!, share) * swell);
    });
    for (const [kind, path] of paths) {
      ctx.fillStyle = this.colors![kind];
      ctx.fill(path);
    }
    if (move.movers.length) this.listeners.onProgress?.(arrived / move.movers.length);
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
    const { ctx } = this;
    const layout = this.layout!;
    const colors = this.colors!;
    const { dpr } = layout;
    if (this.selected >= 0 && this.selected < layout.x.length && layout.size[this.selected]) {
      const dot = layout.size[this.selected]!;
      for (const [width, color] of [
        [5, colors.surface],
        [2, colors.ink],
      ] as const) {
        ctx.beginPath();
        ctx.arc(
          layout.x[this.selected]! * dpr,
          layout.y[this.selected]! * dpr,
          dot / 2 + 4 * dpr,
          0,
          Math.PI * 2,
        );
        ctx.lineWidth = width * dpr;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }
  }
}
