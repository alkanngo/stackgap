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
 * they stand, then fly straight to their new places. Each group of the others moves as one: its
 * block slides a short way while its old picture dissolves into its new one. No dot of the mass
 * travels on its own, so nothing scatters.
 */
const HOT_MS = 150;
const TRAVEL_MS = 450;
const STAGGER_MS = 300;
export const DURATION_MS = HOT_MS + STAGGER_MS + TRAVEL_MS;
const SLIDE_MS = 350;
/** The farthest a block slides, in grid steps. */
const SLIDE_STEPS = 6;
const BATCH = 250;
const FIRST_PARTS = 4;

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

/** One group's picture before and after, and how far its block has moved. */
type Layer = { from: HTMLCanvasElement; to: HTMLCanvasElement; shift: number };

type Move = {
  /** The dots that cross the line. */
  movers: number[];
  fromX: Float32Array;
  fromY: Float32Array;
  fromSize: Uint8Array;
  layers: Layer[];
  startedAt: number;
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
  /** The ads that crossed in the latest change: ringed until the next one. */
  private marked: readonly number[] = [];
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

  setMarked(ads: readonly number[]) {
    this.marked = ads;
    if (!this.move && !this.later) this.draw();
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
    const now = this.move ? this.positions(performance.now()) : null;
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
    const stayed: { from: number[]; to: number[]; changed: boolean; right: [number, number] }[] =
      [];
    const fromKind: Kind[] = [];
    const layerOf = (kind: Kind) =>
      (stayed[KINDS.indexOf(kind)] ??= { from: [], to: [], changed: false, right: [0, 0] });
    for (let i = 0; i < layout.x.length; i++) {
      const was = before.size[i] ? this.kind(before, beforeZone, i) : null;
      const is = layout.size[i] ? this.kind(layout, zone, i) : null;
      if (was && is && (zone[i] === ZONE.over) !== (beforeZone[i] === ZONE.over)) {
        movers.push(i);
        continue;
      }
      const moved =
        was !== is ||
        before.size[i] !== layout.size[i] ||
        Math.abs(fromX[i]! - layout.x[i]!) > 0.1 ||
        Math.abs(fromY[i]! - layout.y[i]!) > 0.1;
      if (was) {
        fromKind[i] = was;
        const layer = layerOf(was);
        layer.from.push(i);
        layer.right[0] = Math.max(layer.right[0], fromX[i]!);
        layer.changed ||= moved;
      }
      if (is) {
        const layer = layerOf(is);
        layer.to.push(i);
        layer.right[1] = Math.max(layer.right[1], layout.x[i]!);
        layer.changed ||= moved;
      }
    }
    const changed = stayed.some((layer) => layer?.changed);
    const duration = movers.length ? DURATION_MS : changed ? SLIDE_MS : 0;
    if (!duration) {
      this.draw();
      this.finish();
      return;
    }
    // the nearest to the line leave first
    movers.sort((a, b) => Math.abs(fromX[a]! - layout.lineX) - Math.abs(fromX[b]! - layout.lineX));
    const far = SLIDE_STEPS * layout.step;
    const picture = (
      ads: readonly number[],
      at: { x: Float32Array; y: Float32Array; size: Uint8Array },
      kind: (i: number) => Kind,
    ) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      this.drawDots(ctx, ads, at, kind);
      return canvas;
    };
    const layers = stayed.filter(Boolean).map(({ from, to, right }): Layer => {
      const dx = from.length && to.length ? right[1] - right[0] : 0;
      return {
        from: picture(from, { x: fromX, y: fromY, size: before.size }, (i) => fromKind[i]!),
        to: picture(to, layout, (i) => this.kind(layout, zone, i)),
        shift: Math.abs(dx) <= far ? dx : 0,
      };
    });
    this.move = {
      movers,
      fromX: fromX.slice(),
      fromY: fromY.slice(),
      fromSize: before.size,
      layers,
      startedAt: performance.now(),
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

  private positions(time: number) {
    const move = this.move!;
    const layout = this.layout!;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const elapsed = time - move.startedAt;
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
    for (const { from, to, shift } of move.layers) {
      const dx = shift * layout.dpr;
      // added, not laid over: a dot that is in both pictures stays solid all the way
      ctx.globalAlpha = 1 - t;
      ctx.drawImage(from, dx * t, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = t;
      ctx.drawImage(to, -dx * (1 - t), 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    let arrived = 0;
    const paths = new Map<Kind, Path2D>();
    move.movers.forEach((i, k) => {
      const raw = this.gone(elapsed, k);
      const share = ease(raw);
      if (raw === 1) arrived++;
      const { x, y } = this.flown(i, share);
      const size = move.fromSize[i]! + (layout.size[i]! - move.fromSize[i]!) * share;
      // at once in the colour of where it is bound
      const kind = this.kind(layout, this.zone, i);
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      this.dot(path as unknown as CanvasRenderingContext2D, x, y, size);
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
    this.drawMarked();
    this.drawRing();
  }

  private drawRange(from: number, to: number, faded = false) {
    const layout = this.layout!;
    const ads = Array.from({ length: to - from }, (_, k) => from + k);
    this.drawDots(this.ctx, ads, layout, (i) => this.kind(layout, this.zone, i), faded);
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
      ctx.globalAlpha = faded && kind !== "over" ? 0.25 : 1;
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

  /** A ring round each dot that has just crossed. */
  private drawMarked() {
    const { ctx } = this;
    const layout = this.layout!;
    const { dpr } = layout;
    const rings = new Path2D();
    for (const i of this.marked) {
      if (!layout.size[i] || this.zone[i] !== ZONE.over) continue;
      const radius = layout.size[i]! / 2 + 1.5 * dpr;
      const [x, y] = [layout.x[i]! * dpr, layout.y[i]! * dpr];
      rings.moveTo(x + radius, y);
      rings.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.lineWidth = dpr;
    ctx.strokeStyle = this.colors!.ink;
    ctx.stroke(rings);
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
