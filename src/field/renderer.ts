import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import type { FieldLayout } from "./layout";
import { ZONE } from "./model";

export type FieldColors = {
  short: string;
  over: string;
  quiet: string;
  /** Short by more than one change. */
  far: string;
  ink: string;
  surface: string;
  /** Ads that have just crossed the line. */
};

/*
 * A change of layout: the ads that cross the line travel to it, along it and into their new place,
 * nearest the line first. Words stand on both sides of the line and never on it, so the way is
 * free. Everything else stays, fades out or fades in.
 */
const WAVE_MS = 540;
const TRAVEL_MS = 580;
export const DURATION_MS = WAVE_MS + TRAVEL_MS;
const BATCH = 250;
const FIRST_PARTS = 4;
/** How long the ring round a dot that has just crossed takes to fade. */
const PULSE_MS = 900;
const FADE_MS = 240;

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

type Kind = "short" | "far" | "over" | "quiet";

export type Listeners = {
  /** The share of the flying dots that have arrived, from 0 to 1. */
  onProgress?: (share: number) => void;
  /** The dots are where they belong. */
  onLand?: () => void;
};

type Move = {
  /** The dots that cross the line. */
  movers: number[];
  /** Each mover's start in the wave. */
  delays: number[];
  /** Where each mover is in the last painted frame. */
  atX: Float32Array;
  atY: Float32Array;
  fromX: Float32Array;
  fromY: Float32Array;
  fromSize: Uint8Array;
  stay: HTMLCanvasElement;
  out: HTMLCanvasElement;
  into: HTMLCanvasElement;
  startedAt: number;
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
  /** One stamp per colour and size. */
  private sprites = new Map<string, HTMLCanvasElement>();
  private move: Move | null = null;
  private frame = 0;
  private index: HitIndex | null = null;
  private listeners: Listeners = {};
  /** The ads that crossed in the latest change. */
  private marked = new Set<number>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    this.ctx = ctx;
  }

  setColors(colors: FieldColors) {
    this.colors = colors;
    this.sprites.clear();
    this.finish();
    this.draw();
  }

  /**
   * Show `layout`, moving there if asked and possible. `onLand` runs when the
   * dots have arrived (at once without motion). Safe to call mid-move: dots in
   * the air carry on from where they are.
   */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean, listeners: Listeners = {}) {
    const before = this.layout;
    const beforeZone = this.zone;
    const move =
      animate &&
      before !== null &&
      before.x.length === layout.x.length &&
      before.width === layout.width &&
      before.dpr === layout.dpr;
    // where everything is now: the last layout, or mid-air
    const fromX = before ? before.x.slice() : new Float32Array(0);
    const fromY = before ? before.y.slice() : new Float32Array(0);
    this.move?.movers.forEach((i, k) => {
      fromX[i] = this.move!.atX[k]!;
      fromY[i] = this.move!.atY[k]!;
    });
    // the page may still be settling while dots are in the air: the same dots then go on to
    // where their places are now
    const flying = this.move && zone.every((z, i) => z === this.zone[i]) ? this.move : null;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.later = 0;
    this.frame = 0;
    this.move = null;
    this.listeners = listeners;
    this.layout = layout;
    this.zone = zone;
    this.index = null;
    const changed: number[] = [];
    if (beforeZone.length === zone.length) {
      for (let i = 0; i < zone.length; i++) if (zone[i] !== beforeZone[i]) changed.push(i);
    }
    if (changed.length > 0) this.marked = new Set(changed);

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
    if (!move || !this.colors) {
      this.draw();
      this.finish();
      return;
    }

    const layer = () => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c.getContext("2d")!;
    };
    const stay = layer();
    const out = layer();
    const into = layer();
    // places filled before and after, by position, size and colour
    type Place = { kind: Kind; x: number; y: number; size: number };
    const places = (l: FieldLayout, z: Uint8Array, skip: Set<number>) => {
      const map = new Map<string, Place>();
      for (let i = 0; i < l.x.length; i++) {
        if (skip.has(i) || !l.size[i]) continue;
        const kind = this.kind(l, z, i);
        const [x, y, size] = [l.x[i]!, l.y[i]!, l.size[i]!];
        const key = `${kind} ${size} ${Math.round(x * l.dpr)} ${Math.round(y * l.dpr)}`;
        map.set(key, { kind, x, y, size });
      }
      return map;
    };
    const movers = flying?.movers ?? changed.filter((i) => before.flies[i] && layout.flies[i]);
    const skip = new Set(movers);
    const were = places(before, beforeZone, skip);
    const are = places(layout, zone, skip);
    for (const [key, at] of are)
      this.stamp(were.has(key) ? stay : into, at.kind, at.x, at.y, at.size);
    for (const [key, at] of were) if (!are.has(key)) this.stamp(out, at.kind, at.x, at.y, at.size);

    // the wave: nearest the line leaves first
    const away = movers.map((i) => Math.abs(fromX[i]! - layout.lineX));
    const far = away.reduce((a, b) => Math.max(a, b), 1);
    this.move = {
      movers,
      delays: flying?.delays ?? away.map((d) => (WAVE_MS * d) / far),
      atX: flying?.atX ?? Float32Array.from(movers, (i) => fromX[i]!),
      atY: flying?.atY ?? Float32Array.from(movers, (i) => fromY[i]!),
      fromX: flying?.fromX ?? fromX,
      fromY: flying?.fromY ?? fromY,
      fromSize: flying?.fromSize ?? before.size,
      stay: stay.canvas,
      out: out.canvas,
      into: into.canvas,
      startedAt: flying?.startedAt ?? performance.now(),
    };
    if (!flying) this.listeners.onProgress?.(0);
    this.paint(performance.now() - this.move.startedAt);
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
    const elapsed = time - this.move!.startedAt;
    if (elapsed >= DURATION_MS) {
      const crossed = this.move!.movers.length > 0;
      this.move = null;
      this.draw();
      this.finish();
      // nothing flew: no ring again round those of the change before
      if (crossed) this.pulse();
      return;
    }
    this.paint(elapsed);
    this.frame = requestAnimationFrame(this.step);
  };

  /** A ring round each dot that has just crossed, fading: then it is a dot like the others. */
  private pulse() {
    const layout = this.layout;
    // a listener may have started another move
    if (!layout || !this.colors || this.move) return;
    const crossed = [...this.marked].filter((i) => this.zone[i] === ZONE.over && layout.size[i]);
    if (crossed.length === 0) return;
    const { ctx, canvas } = this;
    const rest = document.createElement("canvas");
    rest.width = canvas.width;
    rest.height = canvas.height;
    rest.getContext("2d")!.drawImage(canvas, 0, 0);
    const { dpr } = layout;
    const started = performance.now();
    const ring = () => {
      const share = (performance.now() - started) / PULSE_MS;
      if (share >= 1) {
        this.frame = 0;
        this.draw();
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(rest, 0, 0);
      const rings = new Path2D();
      for (const i of crossed) {
        const radius = layout.size[i]! / 2 + (1 + 2 * share) * dpr;
        const [x, y] = [layout.x[i]! * dpr, layout.y[i]! * dpr];
        rings.moveTo(x + radius, y);
        rings.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.globalAlpha = 1 - share;
      ctx.lineWidth = dpr;
      ctx.strokeStyle = this.colors!.over;
      ctx.stroke(rings);
      ctx.globalAlpha = 1;
      this.frame = requestAnimationFrame(ring);
    };
    ring();
  }

  private kind(layout: FieldLayout, zone: Uint8Array, i: number): Kind {
    if (zone[i] === ZONE.unscored) return "quiet";
    if (zone[i] === ZONE.over) return "over";
    return layout.far[i] ? "far" : "short";
  }

  /** A stamp at exactly the dot's size in device pixels. */
  private stamp(ctx: CanvasRenderingContext2D, kind: Kind, x: number, y: number, size: number) {
    const key = `${kind} ${size}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = size;
      const c = sprite.getContext("2d")!;
      c.fillStyle = this.colors![kind];
      c.beginPath();
      c.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      c.fill();
      this.sprites.set(key, sprite);
    }
    // whole device pixels, so every dot has the same edge
    const { dpr } = this.layout!;
    ctx.drawImage(sprite, Math.round(x * dpr - size / 2), Math.round(y * dpr - size / 2));
  }

  private paint(elapsed: number) {
    const { ctx } = this;
    const layout = this.layout!;
    const move = this.move!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(move.stay, 0, 0);
    ctx.globalAlpha = 1 - clamp(elapsed / FADE_MS);
    ctx.drawImage(move.out, 0, 0);
    ctx.globalAlpha = clamp(elapsed / FADE_MS);
    ctx.drawImage(move.into, 0, 0);
    ctx.globalAlpha = 1;
    const { x, y, lineX, dpr } = layout;
    let arrived = 0;
    const paths = new Map<Kind, Path2D>();
    for (let k = 0; k < move.movers.length; k++) {
      const i = move.movers[k]!;
      const raw = clamp((elapsed - move.delays[k]!) / TRAVEL_MS);
      const [fx, fy, tx, ty] = [move.fromX[i]!, move.fromY[i]!, x[i]!, y[i]!];
      // to the line, along it, and off it: as far along the three legs as its time is
      const legs = [Math.abs(lineX - fx), Math.abs(ty - fy), Math.abs(tx - lineX)] as const;
      let gone = ease(raw) * (legs[0] + legs[1] + legs[2]);
      let atX = lineX;
      let atY = ty;
      // it keeps its size on the way and takes the new one as it comes off the line
      let size = move.fromSize[i]!;
      if (gone < legs[0]) {
        atX = fx + Math.sign(lineX - fx) * gone;
        atY = fy;
      } else if ((gone -= legs[0]) < legs[1]) {
        atY = fy + Math.sign(ty - fy) * gone;
      } else {
        const share = legs[2] ? Math.min(1, (gone - legs[1]) / legs[2]) : 1;
        atX = lineX + (tx - lineX) * share;
        size += (layout.size[i]! - size) * share;
      }
      if (raw === 1) arrived++;
      move.atX[k] = atX;
      move.atY[k] = atY;
      // waiting dots still look as they did; flying ones are in the accent
      let kind = this.kind(layout, this.zone, i);
      if (raw === 0) kind = this.zone[i] === ZONE.over ? "short" : "over";
      else if (raw < 1) kind = "over";
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      const [cx, cy, radius] = [atX * dpr, atY * dpr, size / 2];
      path.moveTo(cx + radius, cy);
      path.arc(cx, cy, radius, 0, Math.PI * 2);
    }
    for (const [kind, path] of paths) {
      ctx.fillStyle = this.colors![kind];
      ctx.fill(path);
    }
    this.listeners.onProgress?.(
      move.movers.length ? arrived / move.movers.length : clamp(elapsed / DURATION_MS),
    );
  }

  /** The first paint: the dots a quarter at a time, each in a task of its own, so none is long. */
  private drawInParts(part = 0) {
    if (part === 0) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const count = this.layout!.x.length;
    const from = Math.ceil((count * part) / FIRST_PARTS);
    this.drawDots(from, Math.ceil((count * (part + 1)) / FIRST_PARTS));
    this.later = window.setTimeout(() => {
      if (part + 2 < FIRST_PARTS) return this.drawInParts(part + 1);
      this.drawDots(Math.ceil((count * (part + 1)) / FIRST_PARTS), count);
      if (this.selected >= 0) this.draw();
      this.finish();
    });
  }

  private draw() {
    if (!this.layout || !this.colors) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawDots(0, this.layout.x.length);
    this.drawRing();
  }

  private drawDots(from: number, to: number) {
    const { ctx } = this;
    const layout = this.layout!;
    const colors = this.colors!;
    // one path per colour, filled a few hundred dots at a time: that costs far less than a stamp
    // per dot, and a third less than a path of thousands of arcs
    const paths = new Map<Kind, { path: Path2D; dots: number }>();
    const fill = (kind: Kind, path: Path2D) => {
      ctx.fillStyle = colors[kind];
      ctx.fill(path);
    };
    const { dpr } = layout;
    for (let i = from; i < to; i++) {
      const dot = layout.size[i]!;
      // an ad without a box on the page is not drawn
      if (!dot) continue;
      const kind = this.kind(layout, this.zone, i);
      let batch = paths.get(kind);
      if (!batch) paths.set(kind, (batch = { path: new Path2D(), dots: 0 }));
      // on the same whole device pixels as the stamps
      const x = Math.round(layout.x[i]! * dpr - dot / 2) + dot / 2;
      const y = Math.round(layout.y[i]! * dpr - dot / 2) + dot / 2;
      batch.path.moveTo(x + dot / 2, y);
      batch.path.arc(x, y, dot / 2, 0, Math.PI * 2);
      if (++batch.dots === BATCH) {
        fill(kind, batch.path);
        paths.set(kind, { path: new Path2D(), dots: 0 });
      }
    }
    for (const [kind, batch] of paths) fill(kind, batch.path);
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
