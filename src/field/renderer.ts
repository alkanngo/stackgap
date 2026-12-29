import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import { flightPoint, gate, type FieldLayout } from "./layout";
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
 * A change of skills is one event: ads crossing the line. An add goes in three steps. The whole
 * field fades once from the old picture to the new one, in place: every ad that changes group
 * without crossing is then in its new group, and those about to cross stand together against the
 * line, already in the accent. Then only they fly, one after another, into the rings that wait for
 * them. Then the gap they left closes by one rigid slide. A loss is the same backwards: the gap
 * opens, the ads fly back and lose the accent, and the field fades to what it now is.
 */
export const FADE_MS = 250;
/** They leave one after another: a stream, which can be followed and counted. */
const STAGGER_MS = 500;
const TRAVEL_MS = 400;
/** However many cross, in the same time: more of them make a denser stream. */
export const CROSS_MS = STAGGER_MS + TRAVEL_MS;
const SLIDE_MS = 200;
export const DURATION_MS = FADE_MS + CROSS_MS + SLIDE_MS;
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

/** The diameter, in device pixels, of a dot that waits to cross: that of the groups' dots. */
const dotOf = (layout: FieldLayout, count: number) =>
  count ? Math.max(2, Math.round(layout.step * 0.78 * layout.dpr)) : 0;

/**
 * What the dots on screen add up to while some are crossing: how many are over the line, and how
 * many of the crossing ones have made their way. The groups short of the line stand still.
 */
export type Tally = { total: number; crossed: number };

export type Listeners = {
  /** While dots are crossing the line. */
  onProgress?: (tally: Tally) => void;
  /** While the field gives way to those crossing: how far down the groups behind them stand. */
  onShift?: (pixels: number) => void;
  /** Those leaving have left the pile: the page may now be laid out anew. */
  onLeft?: () => void;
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
/** Of a dot in a snapshot: on its way, or waiting to be, and so counted on neither side. */
const CROSSING = -3;

type Point = { x: number; y: number };

/** One dot that crosses the line, with where it starts and ends. */
type Crosser = { i: number; from: Point; to: Point; turn: number; size: number };

type Move = {
  /** `arrive`: fade, cross, close. `leave`: open, cross; the fade comes with the next layout. */
  kind: "arrive" | "leave";
  clock: Clock;
  crossers: Crosser[];
  /** The two pictures an arrival fades between: what was there, and how it sets out. */
  old: HTMLCanvasElement | null;
  next: HTMLCanvasElement | null;
  /** What stands still while dots cross, and what slides to close the gap or to open it. */
  still: HTMLCanvasElement;
  slides: HTMLCanvasElement;
  /** Who is in that slide, and how far the slide goes. */
  sliding: Set<number>;
  dx: number;
  dy: number;
  /** The ads over the line, the crossing ones left out. */
  total: number;
  /** An arrival whose crossing dots are over the line when they are there. */
  duration: number;
  /** Where the dots stand while they cross: that of an arrival's gate, or of a departure's pile. */
  layout: FieldLayout;
  zone: Uint8Array;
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
    const layout = this.move?.layout ?? this.layout;
    if (!layout) return null;
    const zones = this.move?.zone ?? this.zone;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const group = Array.from(zones, (zone, i) =>
      zone === ZONE.over ? OVER : zone === ZONE.unscored ? UNSCORED : layout.far[i]!,
    );
    const move = this.move;
    if (move) {
      const [sx, sy] = this.slid(move.clock.elapsed);
      for (const i of move.sliding) {
        x[i] = x[i]! + sx;
        y[i] = y[i]! + sy;
      }
      for (const crosser of move.crossers) {
        const share = this.gone(move, crosser);
        const at = this.flown(move, crosser, share);
        x[crosser.i] = at.x;
        y[crosser.i] = at.y;
        const landed = move.kind === "arrive" ? share >= 1 : share <= 0;
        group[crosser.i] = landed ? OVER : CROSSING;
      }
    }
    return {
      // without a dot on the page, no place
      x: Array.from(x, (at, i) => (layout.size[i] ? at : -1)),
      y: Array.from(y, (at, i) => (layout.size[i] ? at : -1)),
      group,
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
   * dots have arrived (at once without motion). Safe to call mid-move: a move to the same ads is
   * laid anew under its own clock, and any other starts from what is on the canvas.
   */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean, listeners: Listeners = {}) {
    const moving = this.move;
    // the same ads laid out again mid-arrival: the move goes on, to the new places
    const again = moving?.kind === "arrive" && this.layout?.of === layout.of;
    const before = again ? moving.layout : this.layout;
    const beforeZone = again ? moving.zone : this.zone;
    const left = moving?.kind === "leave";
    const can =
      animate &&
      before !== null &&
      before.x.length === layout.x.length &&
      before.width === layout.width &&
      before.dpr === layout.dpr;
    // the picture as it is now, before the canvas may change its size
    const old = can ? (again ? moving.old : this.copy()) : null;
    this.stop();
    this.listeners = listeners;
    const previous = this.layout;
    const previousZone = this.zone;
    this.layout = layout;
    this.zone = zone;
    this.index = null;
    listeners.onShift?.(0);

    const w = Math.round(layout.width * layout.dpr);
    const h = Math.round(layout.height * layout.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (!previous && this.colors) {
      this.drawInParts();
      return;
    }
    if (!can || !old || !this.colors) {
      this.draw();
      this.finish();
      return;
    }
    const gained: number[] = [];
    let changed = false;
    const from = again ? moving.crossers : null;
    for (let i = 0; i < layout.x.length; i++) {
      if (!layout.size[i]) continue;
      // after a departure every dot has made its way: only the fade is left
      if (!left && from === null && zone[i] === ZONE.over && beforeZone[i] !== ZONE.over) {
        gained.push(i);
      }
      changed ||=
        previousZone[i] !== zone[i] ||
        previous!.size[i] !== layout.size[i] ||
        Math.abs(previous!.x[i]! - layout.x[i]!) > 0.1 ||
        Math.abs(previous!.y[i]! - layout.y[i]!) > 0.1;
    }
    if (from) gained.push(...from.map((crosser) => crosser.i));
    if (!again && !left && !changed && !gained.length) {
      this.draw();
      this.finish();
      return;
    }
    this.move = this.arrival(layout, zone, gained, old, again ? moving.clock : clock());
    this.run();
  }

  /**
   * The ads in `leaving` go back over the line, on the picture as it stands: a gap opens in the
   * nearest group, they fly to it and lose the accent. `onLeft` runs when they are there; the next
   * layout then fades in. False where there is nothing to fly from.
   */
  leave(leaving: readonly number[], listeners: Listeners = {}): boolean {
    const layout = this.layout;
    if (!layout || !this.colors) return false;
    const gone = new Set(leaving.filter((i) => layout.size[i]));
    const spots = gate(layout, gone.size);
    if (!gone.size || !spots.places.length) return false;
    this.stop();
    this.listeners = listeners;
    // the last to be piled is the first to leave
    const order = layout.pile.filter((i) => gone.has(i)).reverse();
    const step = dotOf(layout, spots.places.length);
    const crossers = order.map((i, k) => ({
      i,
      from: { x: layout.x[i]!, y: layout.y[i]! },
      to: spots.places[k]!,
      turn: k / order.length,
      size: step,
    }));
    const sliding = this.behind(layout, this.zone, gone);
    const total = this.counted(layout, this.zone, gone);
    this.move = {
      kind: "leave",
      clock: clock(),
      crossers,
      old: null,
      next: null,
      still: this.layer(layout, this.zone, (i) => !gone.has(i) && !sliding.has(i)),
      slides: this.layer(layout, this.zone, (i) => sliding.has(i)),
      sliding,
      dx: spots.dx,
      dy: spots.dy,
      total,
      duration: FADE_MS + CROSS_MS,
      layout,
      zone: this.zone,
    };
    this.run();
    return true;
  }

  /** The plan of an arrival: `gained` are the ads that come over the line. */
  private arrival(
    layout: FieldLayout,
    zone: Uint8Array,
    gained: number[],
    old: HTMLCanvasElement,
    at: Clock,
  ): Move {
    const spots = gate(layout, gained.length);
    // they wait in the order of the places they will take, so that the stream is one
    const place = new Map(layout.pile.map((i, k) => [i, k]));
    const order = spots.places.length
      ? [...gained].sort((a, b) => place.get(a)! - place.get(b)!)
      : [];
    const size = dotOf(layout, spots.places.length);
    const crossers = order.map((i, k) => ({
      i,
      from: spots.places[k]!,
      to: { x: layout.x[i]!, y: layout.y[i]! },
      turn: k / order.length,
      size,
    }));
    const flying = new Set(order);
    const sliding = order.length ? this.behind(layout, zone, flying) : new Set<number>();
    const total = this.counted(layout, zone, flying);
    return {
      kind: "arrive",
      clock: at,
      crossers,
      old,
      next: null,
      still: this.layer(layout, zone, (i) => !flying.has(i) && !sliding.has(i)),
      slides: this.layer(layout, zone, (i) => sliding.has(i)),
      sliding,
      dx: spots.dx,
      dy: spots.dy,
      total,
      duration: order.length ? DURATION_MS : FADE_MS,
      layout,
      zone,
    };
  }

  /**
   * Who gives way to those at the gate: on a phone all that stands under the line, else the group
   * against it, in whose columns they stand.
   */
  private behind(layout: FieldLayout, zone: Uint8Array, crossing: ReadonlySet<number>) {
    const behind = new Set<number>();
    for (let i = 0; i < layout.x.length; i++) {
      if (!layout.size[i] || crossing.has(i) || zone[i] === ZONE.over) continue;
      if (layout.mode === "phone" || (zone[i] === ZONE.short && layout.far[i] === 0)) behind.add(i);
    }
    return behind;
  }

  /** The ads over the line, without those crossing. */
  private counted(layout: FieldLayout, zone: Uint8Array, crossing: ReadonlySet<number>) {
    let total = 0;
    for (let i = 0; i < layout.x.length; i++) {
      if (!crossing.has(i) && zone[i] === ZONE.over) total++;
    }
    return total;
  }

  private blank() {
    const picture = document.createElement("canvas");
    picture.width = this.canvas.width;
    picture.height = this.canvas.height;
    return picture;
  }

  private copy() {
    const picture = this.blank();
    picture.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return picture;
  }

  /** The dots of `layout` that `shown` picks, drawn once, to be laid on each frame. */
  private layer(layout: FieldLayout, zone: Uint8Array, shown: (i: number) => boolean) {
    const picture = this.blank();
    const ads: number[] = [];
    for (let i = 0; i < layout.x.length; i++) if (shown(i)) ads.push(i);
    this.drawDots(picture.getContext("2d")!, ads, layout, (i) => this.kind(layout, zone, i));
    return picture;
  }

  private run() {
    this.paint();
    this.frame = requestAnimationFrame(this.step);
  }

  private stop() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.later = 0;
    this.frame = 0;
    this.move = null;
    this.listeners = {};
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
    const { onLand } = this.listeners;
    this.stop();
    onLand?.();
  }

  private readonly step = (time: number) => {
    const move = this.move!;
    const elapsed = tickTo(move.clock, time);
    if (elapsed >= move.duration) {
      if (move.kind === "leave") {
        // the picture stays as it is until the new layout comes
        move.clock.elapsed = move.duration;
        this.paint();
        this.frame = 0;
        const { onLeft } = this.listeners;
        onLeft?.();
        return;
      }
      this.move = null;
      this.draw();
      this.listeners.onShift?.(0);
      this.finish();
      return;
    }
    this.paint();
    this.frame = requestAnimationFrame(this.step);
  };

  private kind(layout: FieldLayout, zone: Uint8Array, i: number): Kind {
    if (zone[i] === ZONE.unscored) return "quiet";
    if (zone[i] === ZONE.over) return "over";
    return (["near", "two", "more"] as const)[layout.far[i]!]!;
  }

  /** How far what gives way stands from its place, `elapsed` into the move. */
  private slid(elapsed: number): [number, number] {
    const move = this.move!;
    if (!move.crossers.length) return [0, 0];
    // opening before a departure, closing after an arrival
    const share =
      move.kind === "leave"
        ? ease(clamp(elapsed / SLIDE_MS))
        : 1 - ease(clamp((elapsed - FADE_MS - CROSS_MS) / SLIDE_MS));
    return [move.dx * share, move.dy * share];
  }

  /** How far a crossing dot has got, from 0 to 1. */
  private gone(move: Move, crosser: Crosser) {
    const start = (move.kind === "leave" ? SLIDE_MS : FADE_MS) + STAGGER_MS * crosser.turn;
    return clamp((move.clock.elapsed - start) / TRAVEL_MS);
  }

  private flown(move: Move, crosser: Crosser, share: number) {
    const { layout } = move;
    return flightPoint(
      crosser.from,
      crosser.to,
      layout.lineX,
      layout.clear,
      ease(share),
      layout.floor,
      layout.lineY,
    );
  }

  private dot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
    const { dpr } = this.layout!;
    ctx.moveTo(x * dpr + size / 2, y * dpr);
    ctx.arc(x * dpr, y * dpr, size / 2, 0, Math.PI * 2);
  }

  /** The field as it stands `elapsed` into the move, onto `ctx`. */
  private compose(ctx: CanvasRenderingContext2D, move: Move) {
    const { layout } = move;
    const { dpr } = layout;
    const [sx, sy] = this.slid(move.clock.elapsed);
    ctx.drawImage(move.still, 0, 0);
    ctx.drawImage(move.slides, sx * dpr, sy * dpr);
    const paths = new Map<Kind, Path2D>();
    const waiting: { x: number; y: number; size: number }[] = [];
    let made = 0;
    for (const crosser of move.crossers) {
      const share = this.gone(move, crosser);
      const at = this.flown(move, crosser, share);
      const arriving = move.kind === "arrive";
      const to = layout.size[crosser.i]!;
      // it grows into the size of the pile, or shrinks back from it
      const size = arriving
        ? crosser.size + (to - crosser.size) * ease(share)
        : to + (crosser.size - to) * ease(share);
      if (arriving && share < 1) waiting.push({ ...crosser.to, size: to });
      // back over the line, it gives up the accent
      const { lineY } = layout;
      const passed =
        !arriving && (lineY === undefined ? at.x < layout.lineX : at.y > lineY) && share > 0;
      const kind: Kind = passed ? "near" : "over";
      if (share >= (arriving ? 1 : 0) && (arriving || share > 0)) made++;
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      this.dot(path as unknown as CanvasRenderingContext2D, at.x, at.y, size);
    }
    this.drawRings(ctx, waiting);
    for (const [kind, path] of paths) {
      ctx.fillStyle = this.colors![kind];
      ctx.fill(path);
    }
    return made;
  }

  private paint() {
    const { ctx } = this;
    const move = this.move!;
    const { elapsed } = move.clock;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let made = 0;
    if (move.kind === "arrive" && elapsed < FADE_MS) {
      // one cross-fade in place: the two pictures added up, so that what stays does not dim.
      // Nothing moves meanwhile, so the new one is drawn once
      if (!move.next) {
        move.next = this.blank();
        this.compose(move.next.getContext("2d")!, move);
      }
      const share = ease(clamp(elapsed / FADE_MS));
      ctx.globalAlpha = 1 - share;
      ctx.drawImage(move.old!, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = share;
      ctx.drawImage(move.next, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    } else made = this.compose(ctx, move);
    const sign = move.kind === "arrive" ? 1 : -1;
    const start = move.kind === "arrive" ? move.total : move.total + move.crossers.length;
    this.listeners.onShift?.(this.slid(elapsed)[1]);
    if (move.crossers.length) {
      this.listeners.onProgress?.({
        total: start + sign * made,
        crossed: made,
      });
      // for tests: written after the listener, so that the page has caught up when this is seen
      this.canvas.dataset.crossed = String(made);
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
    this.drawRings(
      this.ctx,
      this.layout.rings.map((at) => ({ ...at, size: this.layout!.ringSize })),
    );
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
    const outline = Math.max(1, dpr);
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
      // those without a score are thin outlines: ads, with nothing in them to score. The middle is
      // wound the other way, out of one fill, which costs a fraction of a stroke
      const inner = dot / 2 - outline;
      if (kind === "quiet" && inner > 0) {
        batch.path.moveTo(x + inner, y);
        batch.path.arc(x, y, inner, 0, Math.PI * 2, true);
      }
      if (++batch.dots === BATCH) {
        fill(kind, batch.path);
        paths.set(kind, { path: new Path2D(), dots: 0 });
      }
    }
    for (const [kind, batch] of paths) fill(kind, batch.path);
  }

  /** Empty places in the pile, where ads would land. */
  private drawRings(
    ctx: CanvasRenderingContext2D,
    rings: readonly { x: number; y: number; size: number }[],
  ) {
    if (rings.length === 0) return;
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
