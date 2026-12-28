import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import { LINE_AT, type FieldLayout } from "./layout/types";
import { ZONE } from "./model";

export type FieldColors = {
  short: string;
  over: string;
  quiet: string;
  ink: string;
  surface: string;
};

/** Longest move and the spread of start times; their sum stays under 700 ms. */
const MOVE_MS = 480;
const STAGGER_MS = 180;
const MAX_DPR = 3;

const ease = (t: number) => 1 - (1 - t) ** 3;

type Sprite = HTMLCanvasElement;

/**
 * Draws a layout of dots on a 2D canvas and moves them to the next one. No
 * framework: give it a canvas, tell it about size, colours and layouts.
 */
export class FieldRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private layout: FieldLayout | null = null;
  private zone: Uint8Array = new Uint8Array(0);
  private preview: Uint8Array | null = null;
  private selected = -1;
  private colors: FieldColors | null = null;
  private sprites: Record<"short" | "over" | "quiet" | "would", Sprite> | null = null;
  private dpr = 1;

  private fromX = new Float32Array(0);
  private fromY = new Float32Array(0);
  private nowX = new Float32Array(0);
  private nowY = new Float32Array(0);
  private delay = new Float32Array(0);
  private startedAt = 0;
  private fromSize = new Float32Array(0);
  private nowSize = new Float32Array(0);
  private frame = 0;
  private index: HitIndex | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    this.ctx = ctx;
  }

  setColors(colors: FieldColors) {
    this.colors = colors;
    this.sprites = null;
    this.draw();
  }

  resize(width: number, height: number, dpr: number) {
    this.dpr = Math.min(MAX_DPR, Math.max(1, dpr));
    const w = Math.round(width * this.dpr);
    const h = Math.round(height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.sprites = null;
      this.draw();
    }
  }

  /** Move to `layout`. Safe to call mid-move: dots carry on from where they are. */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean) {
    const n = layout.x.length;
    const move = animate && this.layout !== null && this.nowX.length === n;
    this.layout = layout;
    this.zone = zone;
    this.index = null;
    this.sprites = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!move) {
      this.nowX = layout.x.slice();
      this.nowY = layout.y.slice();
      this.nowSize = layout.size.slice();
      this.draw();
      return;
    }
    this.fromX = this.nowX.slice();
    this.fromY = this.nowY.slice();
    this.fromSize = this.nowSize.slice();
    this.delay = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // a fixed, scattered order: dots leave a group a few at a time
      this.delay[i] = (((i * 2654435761) >>> 0) / 4294967296) * STAGGER_MS;
    }
    this.startedAt = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  setSelected(i: number) {
    this.selected = i;
    if (!this.frame) this.draw();
  }

  /** Marks ads (1) that would cross the line, or clears with null. */
  setPreview(preview: Uint8Array | null) {
    this.preview = preview;
    if (!this.frame) this.draw();
  }

  hitTest(x: number, y: number, radius: number): number {
    if (!this.layout) return -1;
    this.index ??= buildHitIndex(this.layout.x, this.layout.y);
    return this.index.nearest(x, y, radius);
  }

  neighbour(from: number, direction: Direction): number {
    return this.layout ? neighbour(this.layout.x, this.layout.y, from, direction) : from;
  }

  /** Where dot `i` comes to rest, for placing a note beside it. */
  position(i: number): { x: number; y: number } | null {
    const x = this.layout?.x[i];
    return x === undefined ? null : { x, y: this.layout!.y[i]! };
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly step = (time: number) => {
    const layout = this.layout!;
    const elapsed = time - this.startedAt;
    const { x, y, size } = layout;
    for (let i = 0; i < x.length; i++) {
      const t = ease(Math.min(1, Math.max(0, (elapsed - this.delay[i]!) / MOVE_MS)));
      this.nowX[i] = this.fromX[i]! + (x[i]! - this.fromX[i]!) * t;
      this.nowY[i] = this.fromY[i]! + (y[i]! - this.fromY[i]!) * t;
      this.nowSize[i] = this.fromSize[i]! + (size[i]! - this.fromSize[i]!) * t;
    }
    this.frame = elapsed < MOVE_MS + STAGGER_MS ? requestAnimationFrame(this.step) : 0;
    this.draw();
  };

  private sprite(color: string, size: number, shape: FieldLayout["shape"], hollow = false) {
    const px = Math.max(1, Math.round(size * this.dpr));
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = px;
    const c = sprite.getContext("2d")!;
    c.fillStyle = c.strokeStyle = color;
    const line = Math.max(1, px * 0.24);
    c.lineWidth = line;
    c.beginPath();
    const inset = hollow ? line / 2 : 0;
    if (shape === "circle") c.arc(px / 2, px / 2, px / 2 - inset, 0, Math.PI * 2);
    else c.rect(inset, inset, px - 2 * inset, px - 2 * inset);
    if (hollow) c.stroke();
    else c.fill();
    return sprite;
  }

  /**
   * A frame of a move. Plain rectangles are many times cheaper than sprites,
   * and at speed nobody can tell; the frame at rest draws the true shapes.
   */
  private drawMoving(colors: FieldColors, lineX: number) {
    const { ctx, dpr, zone, nowX, nowY, nowSize } = this;
    // a square of a circle's area
    const scale = this.layout!.shape === "circle" ? 0.89 : 1;
    const passes = [
      [colors.quiet, (i: number) => zone[i] === ZONE.unscored],
      [colors.over, (i: number) => zone[i] !== ZONE.unscored && nowX[i]! > lineX],
      [colors.short, (i: number) => zone[i] !== ZONE.unscored && nowX[i]! <= lineX],
    ] as const;
    for (const [color, includes] of passes) {
      ctx.fillStyle = color;
      for (let i = 0; i < nowX.length; i++) {
        if (!includes(i)) continue;
        const side = Math.max(1, Math.round(nowSize[i]! * scale * dpr));
        const left = Math.round(nowX[i]! * dpr - side / 2);
        const top = Math.round(nowY[i]! * dpr - side / 2);
        ctx.fillRect(left / dpr, top / dpr, side / dpr, side / dpr);
      }
    }
  }

  private draw() {
    const { ctx, layout, colors, dpr } = this;
    if (!layout || !colors) return;
    const { shape } = layout;
    // one sprite per colour at the largest size; smaller dots are scaled down
    let size = 1;
    for (const each of layout.size) size = Math.max(size, each);
    this.sprites ??= {
      short: this.sprite(colors.short, size, shape),
      over: this.sprite(colors.over, size, shape),
      quiet: this.sprite(colors.quiet, size, shape),
      would: this.sprite(colors.over, size, shape, true),
    };
    const sprites = this.sprites;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width / dpr, this.canvas.height / dpr);
    const lineX = layout.width * LINE_AT;
    if (this.frame) this.drawMoving(colors, lineX);
    else {
      // squares land on whole device pixels so the grid stays crisp at rest
      const snap = shape === "square";
      for (let i = 0; i < this.nowX.length; i++) {
        // colour follows position: a dot takes the accent as it passes the line
        const sprite =
          this.zone[i] === ZONE.unscored
            ? sprites.quiet
            : this.nowX[i]! > lineX
              ? sprites.over
              : this.preview?.[i]
                ? sprites.would
                : sprites.short;
        const side = this.nowSize[i]!;
        let left = this.nowX[i]! - side / 2;
        let top = this.nowY[i]! - side / 2;
        if (snap) {
          left = Math.round(left * dpr) / dpr;
          top = Math.round(top * dpr) / dpr;
        }
        ctx.drawImage(sprite, left, top, side, side);
      }
    }
    if (this.selected >= 0 && this.selected < this.nowX.length) {
      const x = this.nowX[this.selected]!;
      const y = this.nowY[this.selected]!;
      const r = Math.max(7, this.nowSize[this.selected]!);
      for (const [width, color] of [
        [5, colors.surface],
        [2, colors.ink],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }
  }
}
