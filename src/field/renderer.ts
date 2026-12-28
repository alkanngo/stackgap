import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import type { FieldLayout } from "./layout";
import { ZONE } from "./model";

export type FieldColors = {
  short: string;
  over: string;
  quiet: string;
  ink: string;
  surface: string;
};

/*
 * A change of layout: the dots that cross the line travel to it, and nothing
 * else is seen to move. The others dissolve from where they were into where they
 * now belong, so no dot ever flies through words.
 */
export const DURATION_MS = 640;
const FADE_START = 120;
const FADE_MS = 360;
const TRAVEL_START = 60;
const TRAVEL_MS = 460;
const STAGGER_MS = 100;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

type Kind = "short" | "over" | "quiet" | "would";

type Move = {
  /** Dots that cross: where they start and the bend they pass through. */
  crossers: number[];
  fromX: Float32Array;
  fromY: Float32Array;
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
    const h = Math.round(layout.height * layout.dpr);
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
    const crossers: number[] = [];
    for (let i = 0; i < layout.x.length; i++) {
      const is = this.kind(zone, i);
      const was = this.kind(beforeZone, i);
      if (is !== was) crossers.push(i);
      else if (before.x[i] === layout.x[i] && before.y[i] === layout.y[i]) {
        this.stamp(stay, is, layout.x[i]!, layout.y[i]!);
      } else {
        this.stamp(out, was, before.x[i]!, before.y[i]!);
        this.stamp(into, is, layout.x[i]!, layout.y[i]!);
      }
    }
    this.move = {
      crossers,
      fromX: before.x,
      fromY: before.y,
      stay: stay.canvas,
      out: out.canvas,
      into: into.canvas,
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
    const faded = clamp((elapsed - FADE_START) / FADE_MS);
    ctx.globalAlpha = faded;
    ctx.drawImage(move.into, 0, 0);
    ctx.globalAlpha = 1 - faded;
    ctx.drawImage(move.out, 0, 0);
    ctx.globalAlpha = 1;
    const { x, y, lineX } = layout!;
    move.crossers.forEach((i, k) => {
      const delay = TRAVEL_START + (STAGGER_MS * k) / move.crossers.length;
      const t = ease(clamp((elapsed - delay) / TRAVEL_MS));
      // a bend at the line: up or down on the short side of it, then across
      const short = Math.min(move.fromX[i]!, x[i]!);
      const bendY = x[i]! > move.fromX[i]! ? y[i]! : move.fromY[i]!;
      const bendX = Math.max(short, lineX - 8);
      const u = 1 - t;
      const atX = u * u * move.fromX[i]! + 2 * u * t * bendX + t * t * x[i]!;
      const atY = u * u * move.fromY[i]! + 2 * u * t * bendY + t * t * y[i]!;
      this.stamp(ctx, atX > lineX ? "over" : "short", atX, atY);
    });
  }

  private draw() {
    const { ctx, layout, colors } = this;
    if (!layout || !colors) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const would = new Set(this.preview);
    for (let i = 0; i < layout.x.length; i++) {
      this.stamp(ctx, would.has(i) ? "would" : this.kind(this.zone, i), layout.x[i]!, layout.y[i]!);
    }
    let ghost = this.zone.reduce((n, z) => n + Number(z === ZONE.over), 0);
    for (let k = 0; k < this.preview.length; k++) {
      const at = layout.overSlot(ghost++);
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
