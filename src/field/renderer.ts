import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import type { FieldLayout } from "./layout";
import { ZONE } from "./model";

export type FieldColors = {
  short: string;
  over: string;
  quiet: string;
  ink: string;
  surface: string;
  /** Ads that have just crossed, over the line and back short of it. */
  newOver: string;
  newShort: string;
};

/*
 * A change of layout: the ads that cross the line fly over it in a staggered
 * stream, nearest the line first, larger and in the accent while in the air.
 * They keep a stronger tone until the next change. Those already over make way
 * along their rows; everything else stays or dissolves.
 */
const WAVE_MS = 360;
const TRAVEL_MS = 460;
export const DURATION_MS = WAVE_MS + TRAVEL_MS;
const OUT_START = 80;
const OUT_MS = 300;
const IN_START = 520;
/** How high the stream arcs where there is air above it, and how much larger its dots are. */
const LIFT = { wide: 24, tablet: 6, phone: 14 };
const SWELL = 1.6;

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const bezier = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

type Kind = "short" | "over" | "quiet" | "would" | "newOver" | "newShort" | "flying";

export type Listeners = {
  /** The share of the flying dots that have arrived, from 0 to 1. */
  onProgress?: (share: number) => void;
  /** The dots are where they belong. */
  onLand?: () => void;
};

type Move = {
  /** Dots in motion: those that cross, then those over the line that make way. */
  movers: number[];
  /** How many of them cross. */
  crossing: number;
  /** Each mover's start in the wave. */
  delays: number[];
  /** Where each mover is in the last painted frame. */
  atX: Float32Array;
  atY: Float32Array;
  fromX: Float32Array;
  fromY: Float32Array;
  fromBig: Uint8Array;
  stay: HTMLCanvasElement;
  out: HTMLCanvasElement;
  into: HTMLCanvasElement;
  /** The ads without a score move as one block when the field's height changes. */
  quiet: HTMLCanvasElement;
  rise: number;
  /** The blocks of the far short slide from where they began, if the words pushed them. */
  shift: number;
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
  private preview: number[] = [];
  private selected = -1;
  private colors: FieldColors | null = null;
  /** Stamps for the small and for the larger dots. */
  private sprites: Record<Kind, HTMLCanvasElement>[] | null = null;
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
    this.sprites = null;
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
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.move = null;
    this.listeners = listeners;
    this.layout = layout;
    this.zone = zone;
    this.index = null;
    this.preview = [];
    if (!before || before.dot !== layout.dot || before.bigDot !== layout.bigDot)
      this.sprites = null;
    // a new layout of the same stack (a resize) keeps the marks
    const wasMarked = this.marked;
    const changed: number[] = [];
    if (beforeZone.length === zone.length) {
      for (let i = 0; i < zone.length; i++) if (zone[i] !== beforeZone[i]) changed.push(i);
    }
    if (changed.length > 0) this.marked = new Set(changed);

    const w = Math.round(layout.width * layout.dpr);
    // tall enough for both while the block below moves; cut to size on landing
    const h = Math.round(Math.max(layout.height, move ? before.height : 0) * layout.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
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
    const quiet = layer();
    // places filled before and after, by position and colour
    type Place = { kind: Kind; x: number; y: number; big: number };
    const places = (l: FieldLayout, z: Uint8Array, marked: Set<number>, skip: Set<number>) => {
      const map = new Map<string, Place>();
      for (let i = 0; i < l.x.length; i++) {
        if (skip.has(i)) continue;
        const kind = this.kind(z, i, marked);
        const [x, y, big] = [l.x[i]!, l.y[i]!, l.big[i]!];
        const key = `${kind} ${big} ${Math.round(x * l.dpr)} ${Math.round(y * l.dpr)}`;
        map.set(key, { kind, x, y, big });
      }
      return map;
    };
    const crossers = changed;
    const crossing = new Set(crossers);
    const height = layout.thick * (layout.bigPitch / layout.dpr);
    const band = (y: number) => Math.floor((y - layout.overTop) / height);
    const pushed: number[] = [];
    for (let i = 0; i < layout.x.length; i++) {
      if (
        zone[i] === ZONE.over &&
        !crossing.has(i) &&
        fromX[i] !== layout.x[i] &&
        band(fromY[i]!) === band(layout.y[i]!) &&
        before.bigPitch === layout.bigPitch
      ) {
        pushed.push(i);
      }
    }
    const movers = [...crossers, ...pushed];
    const skip = new Set(movers);
    for (let i = 0; i < layout.x.length; i++) {
      if (zone[i] !== ZONE.unscored) continue;
      skip.add(i);
      this.stamp(quiet, "quiet", layout.x[i]!, layout.y[i]!, 0);
    }
    const were = places(before, beforeZone, wasMarked, skip);
    // where the far short moved as a block, compare them in their new place and slide them there
    const shift = layout.restTop - before.restTop;
    if (shift !== 0) {
      const moved = [...were].filter(([, at]) => at.x < layout.lineX && at.y > before.restTop);
      for (const [key] of moved) were.delete(key);
      for (const [, at] of moved) {
        const y = at.y + shift;
        const px = [at.x, y].map((v) => Math.round(v * layout.dpr));
        were.set(`${at.kind} ${at.big} ${px.join(" ")}`, { ...at, y });
      }
    }
    const are = places(layout, zone, this.marked, skip);
    for (const [key, at] of are)
      this.stamp(were.has(key) ? stay : into, at.kind, at.x, at.y, at.big);
    for (const [key, at] of were) if (!are.has(key)) this.stamp(out, at.kind, at.x, at.y, at.big);

    // the wave: nearest the line leaves first; those already over make way at once
    const away = crossers.map((i) => Math.abs(fromX[i]! - layout.lineX));
    const far = away.reduce((a, b) => Math.max(a, b), 1);
    this.move = {
      movers,
      crossing: crossers.length,
      delays: movers.map((_, k) => (k < crossers.length ? (WAVE_MS * away[k]!) / far : 0)),
      atX: Float32Array.from(movers, (i) => fromX[i]!),
      atY: Float32Array.from(movers, (i) => fromY[i]!),
      fromX,
      fromY,
      fromBig: before.big,
      stay: stay.canvas,
      out: out.canvas,
      into: into.canvas,
      quiet: quiet.canvas,
      rise: (before.main - layout.main) * layout.dpr,
      shift: shift * layout.dpr,
      startedAt: performance.now(),
    };
    this.listeners.onProgress?.(0);
    this.paint(0);
    this.frame = requestAnimationFrame(this.step);
  }

  setSelected(i: number) {
    // every dot is drawn again, so only for a change
    if (i === this.selected) return;
    this.selected = i;
    if (!this.move) this.draw();
  }

  /** Outlines the ads that would cross, and their places over the line. */
  setPreview(ads: number[]) {
    if (ads.length === this.preview.length && ads.every((i, k) => i === this.preview[k])) return;
    this.preview = ads;
    if (!this.move) this.draw();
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
    this.frame = 0;
    this.move = null;
    this.listeners = {};
  }

  private finish() {
    cancelAnimationFrame(this.frame);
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
      this.move = null;
      this.draw();
      this.finish();
      return;
    }
    this.paint(elapsed);
    this.frame = requestAnimationFrame(this.step);
  };

  private kind(zone: Uint8Array, i: number, marked: Set<number>): Kind {
    if (zone[i] === ZONE.unscored) return "quiet";
    const over = zone[i] === ZONE.over;
    if (marked.has(i)) return over ? "newOver" : "newShort";
    return over ? "over" : "short";
  }

  /** One sprite per colour at exactly the dot's size in device pixels. */
  private sprite(color: string, px: number, hollow = false) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = px;
    const c = sprite.getContext("2d")!;
    c.fillStyle = c.strokeStyle = color;
    const line = Math.max(1, Math.round(px * 0.22));
    c.lineWidth = line;
    c.beginPath();
    c.arc(px / 2, px / 2, px / 2 - (hollow ? line / 2 : 0), 0, Math.PI * 2);
    if (hollow) c.stroke();
    else c.fill();
    return sprite;
  }

  private stamp(ctx: CanvasRenderingContext2D, kind: Kind, x: number, y: number, big: number) {
    const { dot, bigDot, dpr } = this.layout!;
    const colors = this.colors!;
    this.sprites ??= [dot, bigDot].map((px) => ({
      short: this.sprite(colors.short, px),
      over: this.sprite(colors.over, px),
      quiet: this.sprite(colors.quiet, px),
      would: this.sprite(colors.over, px, true),
      newOver: this.sprite(colors.newOver, px),
      newShort: this.sprite(colors.newShort, px),
      // in the air every dot is one of those that move
      flying: this.sprite(colors.over, Math.round(bigDot * SWELL)),
    }));
    // whole device pixels, so every dot has the same edge
    const sprite = this.sprites[big]![kind];
    const half = sprite.width / 2;
    ctx.drawImage(sprite, Math.round(x * dpr - half), Math.round(y * dpr - half));
  }

  private paint(elapsed: number) {
    const { ctx, layout } = this;
    const move = this.move!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // left of the line and below the rows, a layer travels with the blocks it holds
    const cut = Math.round(layout!.restTop * layout!.dpr);
    const side = Math.round(layout!.lineX * layout!.dpr);
    const left = 1 - ease(clamp(elapsed / DURATION_MS));
    const lag = Math.round(move.shift * left);
    const lay = (layer: HTMLCanvasElement) => {
      if (lag === 0) {
        ctx.drawImage(layer, 0, 0);
        return;
      }
      const { width: w, height: h } = layer;
      ctx.drawImage(layer, 0, 0, w, cut, 0, 0, w, cut);
      ctx.drawImage(layer, side, cut, w - side, h - cut, side, cut, w - side, h - cut);
      ctx.drawImage(layer, 0, cut, side, h - cut, 0, cut - lag, side, h - cut);
    };
    lay(move.stay);
    ctx.drawImage(move.quiet, 0, Math.round(move.rise * left));
    ctx.globalAlpha = 1 - clamp((elapsed - OUT_START) / OUT_MS);
    lay(move.out);
    ctx.globalAlpha = clamp((elapsed - IN_START) / (DURATION_MS - IN_START));
    lay(move.into);
    ctx.globalAlpha = 1;
    const { x, y, lineX } = layout!;
    const lift = LIFT[layout!.mode];
    let arrived = 0;
    // those making way first, so that the stream flies over them
    for (let k = move.movers.length - 1; k >= 0; k--) {
      const i = move.movers[k]!;
      const raw = clamp((elapsed - move.delays[k]!) / TRAVEL_MS);
      const t = ease(raw);
      const [fx, fy, tx, ty] = [move.fromX[i]!, move.fromY[i]!, x[i]!, y[i]!];
      const crosses = k < move.crossing;
      let atX = fx + (tx - fx) * t;
      let atY = fy + (ty - fy) * t;
      if (crosses) {
        // one path over the line: up and through at the same place for all
        atX = bezier(fx, lineX, lineX, tx, t);
        atY = bezier(fy, fy - lift, ty - lift, ty, t);
        if (raw === 1) arrived++;
      }
      move.atX[k] = atX;
      move.atY[k] = atY;
      // waiting dots still look as they did; flying ones are in the accent
      let kind = this.kind(this.zone, i, this.marked);
      if (crosses && raw < 1) {
        kind = raw > 0 ? "flying" : this.zone[i] === ZONE.over ? "short" : "over";
      }
      // on its way it has the size of where it is going
      this.stamp(ctx, kind, atX, atY, raw === 0 ? move.fromBig[i]! : layout!.big[i]!);
    }
    this.listeners.onProgress?.(
      move.crossing ? arrived / move.crossing : clamp(elapsed / DURATION_MS),
    );
  }

  private draw() {
    const { ctx, layout, colors } = this;
    if (!layout || !colors) return;
    const h = Math.round(layout.height * layout.dpr);
    if (this.canvas.height !== h) this.canvas.height = h;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const would = new Set(this.preview);
    // the whole field at once: one path per colour costs far less than a stamp per dot
    const paths = new Map<keyof FieldColors, Path2D>();
    const { dpr } = layout;
    for (let i = 0; i < layout.x.length; i++) {
      const big = layout.big[i]!;
      if (would.has(i)) {
        this.stamp(ctx, "would", layout.x[i]!, layout.y[i]!, big);
        continue;
      }
      const kind = this.kind(this.zone, i, this.marked) as keyof FieldColors;
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      // on the same whole device pixels as the sprites
      const dot = big ? layout.bigDot : layout.dot;
      const x = Math.round(layout.x[i]! * dpr - dot / 2) + dot / 2;
      const y = Math.round(layout.y[i]! * dpr - dot / 2) + dot / 2;
      path.moveTo(x + dot / 2, y);
      path.arc(x, y, dot / 2, 0, Math.PI * 2);
    }
    for (const [kind, path] of paths) {
      ctx.fillStyle = colors[kind];
      ctx.fill(path);
    }
    for (let k = 0; k < this.preview.length; k++) {
      const at = layout.overSlot(k);
      this.stamp(ctx, "would", at.x, at.y, 1);
    }
    if (this.selected >= 0 && this.selected < layout.x.length) {
      const dot = layout.big[this.selected] ? layout.bigDot : layout.dot;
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
