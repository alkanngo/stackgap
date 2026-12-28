import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import { THICK, type FieldLayout } from "./layout";
import { ZONE } from "./model";

export type FieldColors = {
  short: string;
  over: string;
  quiet: string;
  ink: string;
  surface: string;
};

/*
 * A change of layout: the ads that cross the line leave in a wave, nearest the
 * line first, and travel to their new places, changing colour at the line.
 * Nothing else is seen to move: a place that is filled before and after stays as
 * it is, the rest dissolve. No dot ever flies through words.
 */
export const DURATION_MS = 660;
const OUT_START = 60;
const OUT_MS = 240;
const IN_START = 380;
const WAVE_MS = 180;
const TRAVEL_MS = 460;

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

type Kind = "short" | "over" | "quiet" | "would";

type Move = {
  /** Dots that cross: where they start and the bend they pass through. */
  crossers: number[];
  /** Each crosser's start in the wave. */
  delays: number[];
  fromX: Float32Array;
  fromY: Float32Array;
  stay: HTMLCanvasElement;
  out: HTMLCanvasElement;
  into: HTMLCanvasElement;
  /** The ads without a score move as one block when the field's height changes. */
  quiet: HTMLCanvasElement;
  rise: number;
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
  private sprites: Record<Kind, HTMLCanvasElement> | null = null;
  private move: Move | null = null;
  private frame = 0;
  private index: HitIndex | null = null;
  private landed: (() => void) | null = null;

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
   * dots have arrived (at once without motion). Safe to call mid-move.
   */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean, onLand?: () => void) {
    const before = this.layout;
    const beforeZone = this.zone;
    const move =
      animate &&
      before !== null &&
      before.x.length === layout.x.length &&
      before.width === layout.width &&
      before.dpr === layout.dpr;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.move = null;
    this.landed = onLand ?? null;
    this.layout = layout;
    this.zone = zone;
    this.index = null;
    this.preview = [];
    if (!before || before.dot !== layout.dot || before.dpr !== layout.dpr) this.sprites = null;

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
    const crossers: number[] = [];
    // places filled before and after, by position and colour
    type Place = { kind: Kind; x: number; y: number };
    const places = (l: FieldLayout, z: Uint8Array, skip: Set<number>) => {
      const map = new Map<string, Place>();
      for (let i = 0; i < l.x.length; i++) {
        if (skip.has(i)) continue;
        const kind = this.kind(z, i);
        const [x, y] = [l.x[i]!, l.y[i]!];
        map.set(`${kind} ${Math.round(x * l.dpr)} ${Math.round(y * l.dpr)}`, { kind, x, y });
      }
      return map;
    };
    // dots that cross, and those over the line that are pushed along their row
    const height = THICK * (layout.pitch / layout.dpr);
    const band = (l: FieldLayout, i: number) => Math.floor((l.y[i]! - l.overTop) / height);
    for (let i = 0; i < layout.x.length; i++) {
      const kind = this.kind(zone, i);
      const pushed =
        kind === "over" &&
        before.x[i] !== layout.x[i] &&
        band(before, i) === band(layout, i) &&
        before.pitch === layout.pitch;
      if (kind !== this.kind(beforeZone, i) || pushed) crossers.push(i);
    }
    const skip = new Set(crossers);
    for (let i = 0; i < layout.x.length; i++) {
      if (zone[i] !== ZONE.unscored) continue;
      skip.add(i);
      this.stamp(quiet, "quiet", layout.x[i]!, layout.y[i]!);
    }
    const were = places(before, beforeZone, skip);
    const are = places(layout, zone, skip);
    for (const [key, at] of are) this.stamp(were.has(key) ? stay : into, at.kind, at.x, at.y);
    for (const [key, at] of were) if (!are.has(key)) this.stamp(out, at.kind, at.x, at.y);

    // the wave: nearest the line leaves first; those already over make way at once
    const short = (i: number) => Math.max(0, layout.lineX - before.x[i]!);
    const far = Math.max(1, ...crossers.map(short));
    const leaving = (i: number) => Math.max(0, before.x[i]! - layout.lineX);
    const wide = Math.max(1, ...crossers.map(leaving));
    this.move = {
      crossers,
      delays: crossers.map((i) =>
        // coming back, the innermost leaves first
        beforeZone[i] === ZONE.over && zone[i] !== ZONE.over
          ? (WAVE_MS * leaving(i)) / wide
          : (WAVE_MS * short(i)) / far,
      ),
      fromX: before.x,
      fromY: before.y,
      stay: stay.canvas,
      out: out.canvas,
      into: into.canvas,
      quiet: quiet.canvas,
      rise: (before.main - layout.main) * layout.dpr,
      startedAt: performance.now(),
    };
    this.paint(0);
    this.frame = requestAnimationFrame(this.step);
  }

  setSelected(i: number) {
    this.selected = i;
    if (!this.move) this.draw();
  }

  /** Outlines the ads that would cross, and their places over the line. */
  setPreview(ads: number[]) {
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
    this.landed = null;
  }

  private finish() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.move = null;
    const done = this.landed;
    this.landed = null;
    done?.();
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

  private kind(zone: Uint8Array, i: number): "short" | "over" | "quiet" {
    return zone[i] === ZONE.unscored ? "quiet" : zone[i] === ZONE.over ? "over" : "short";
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

  private stamp(ctx: CanvasRenderingContext2D, kind: Kind, x: number, y: number) {
    const { dot, dpr } = this.layout!;
    const colors = this.colors!;
    this.sprites ??= {
      short: this.sprite(colors.short, dot),
      over: this.sprite(colors.over, dot),
      quiet: this.sprite(colors.quiet, dot),
      would: this.sprite(colors.over, dot, true),
    };
    // whole device pixels, so every dot has the same edge
    ctx.drawImage(this.sprites[kind], Math.round(x * dpr - dot / 2), Math.round(y * dpr - dot / 2));
  }

  private paint(elapsed: number) {
    const { ctx, layout } = this;
    const move = this.move!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(move.stay, 0, 0);
    ctx.drawImage(move.quiet, 0, Math.round(move.rise * (1 - ease(clamp(elapsed / DURATION_MS)))));
    ctx.globalAlpha = 1 - clamp((elapsed - OUT_START) / OUT_MS);
    ctx.drawImage(move.out, 0, 0);
    ctx.globalAlpha = clamp((elapsed - IN_START) / (DURATION_MS - IN_START));
    ctx.drawImage(move.into, 0, 0);
    ctx.globalAlpha = 1;
    const { x, y, lineX } = layout!;
    move.crossers.forEach((i, k) => {
      const t = ease(clamp((elapsed - move.delays[k]!) / TRAVEL_MS));
      const [fx, fy, tx, ty] = [move.fromX[i]!, move.fromY[i]!, x[i]!, y[i]!];
      // the bend is on the far side of the line, where there are no words
      const [bx, by] = tx > fx ? [tx, fy] : [fx, ty];
      const u = 1 - t;
      const atX = u * u * fx + 2 * u * t * bx + t * t * tx;
      const atY = u * u * fy + 2 * u * t * by + t * t * ty;
      this.stamp(ctx, atX > lineX ? "over" : "short", atX, atY);
    });
  }

  private draw() {
    const { ctx, layout, colors } = this;
    if (!layout || !colors) return;
    const h = Math.round(layout.height * layout.dpr);
    if (this.canvas.height !== h) this.canvas.height = h;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const would = new Set(this.preview);
    for (let i = 0; i < layout.x.length; i++) {
      this.stamp(ctx, would.has(i) ? "would" : this.kind(this.zone, i), layout.x[i]!, layout.y[i]!);
    }
    for (let k = 0; k < this.preview.length; k++) {
      const at = layout.overSlot(k);
      this.stamp(ctx, "would", at.x, at.y);
    }
    if (this.selected >= 0 && this.selected < layout.x.length) {
      const { dpr, dot } = layout;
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
