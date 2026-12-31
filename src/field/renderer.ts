import { buildHitIndex, neighbour, type Direction, type HitIndex } from "./hit";
import {
  BLOCKS,
  blockSlot,
  laneSources,
  matchSlot,
  type BlockKey,
  type FieldLayout,
  type Point,
} from "./layout";
import { restGroups, ZONE } from "./model";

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
 * A change of skills is one movement: ads crossing the line. Those about to cross stand in the
 * column(s) nearest the line, in the rows (on a phone the columns) of the places that wait for them:
 * two neighbours for one row of large matches. They turn to the accent there and fly over, side by
 * side and almost level, one wave from the first row to the last (the columns that fill past the
 * line each a wave of their own, all at once), and grow to a match's size as they pass the line,
 * to stay so. Each block stays; it may slide as one, and gains or loses
 * dots one by one. A loss is the same backwards. The numbers are what the dots on screen add up to,
 * from the first frame to the last.
 */
export const TURN_MS = 100;
export const STAGGER_MS = 350;
export const TRAVEL_MS = 550;
const SLIDE_MS = 400;
// more than one step past the last landing, so that every dot is seen where it lands
export const DURATION_MS = 1100;
/**
 * The most one frame moves the animation on. On a slow machine a change takes longer and is still
 * seen step by step: with the wall clock, one long frame would jump from the dots at rest to the
 * dots landed, past the lighting up, the flight and the count.
 */
export const MAX_STEP_MS = 70;
const BATCH = 250;
const FIRST_PARTS = 4;
/**
 * The most canvas pixels to a CSS pixel while dots are on their way. A slow phone spends most of a
 * frame on the canvas itself; at twice the CSS size nobody sees it on dots that move, and the frame
 * that lands is drawn at the screen's own density again.
 */
export const FLIGHT_DPR = 2;
/** After landing, newcomers stand out this long: larger, then as the rest. */
export const PULSE_MS = 1500;
const PULSE_EDGE_MS = 250;
const PULSE = 0.3;

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const between = (a: Point, b: Point, t: number) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

type Kind = "near" | "two" | "more" | "over" | "quiet" | "ring";
const TONE = { one: "near", two: "two", more: "more" } as const;

/** What the dots on screen add up to while they move: over the line, and in each block. */
export type Tally = {
  total: number;
  crossed: number;
  /** How far each block's words are from their place just now, so that they stay with its dots. */
  words: Record<BlockKey, Point>;
} & Record<BlockKey, number>;

/** On a phone: the height of a block's words over its dots. */
const WORDS_PX = 24;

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
/** Of a dot in a snapshot: on its way, or waiting to be, and so counted on neither side. */
const CROSSING = -3;

/** A dot drawn by itself this frame. */
type Loose = Point & {
  kind: Kind;
  alpha: number;
  large: number;
  /** What it counts as, or nothing where it is too faint to count or drawn a second time. */
  group: number | null;
  /** The ad, of one that crosses the line. */
  ad: number;
};

/**
 * The frame as it is painted, for tests: each dot, what it counts as (-1 over the line, 0 to 2 the
 * block short of it, -3 on its way over) and the ad of one that crosses; and how far each block is
 * from its place.
 */
export type Drawn = {
  dots: (Point & { group: number; ad: number; r: number })[];
  offsets: Point[];
  /** How much of that is a block going down under the line or the block above it. */
  down: number[];
  /** Where the line stands, and the grid's step. */
  lineX: number;
  lineY?: number;
  step: number;
};

/** One dot that crosses the line. */
type Crosser = {
  /** On offer just now: it sets out as the ring it was. */
  ringed: boolean;
  i: number;
  block: BlockKey;
  from: Point;
  to: Point;
  turn: number;
  /** Where the matches change size, what is left to go once over, in the closing move. */
  settle: Point;
};

/** How wide the dot a finger chose is drawn at least. */
const LIFTED_PX = 14;

type Block = {
  /** How many ads it held, and will hold. */
  n0: number;
  n1: number;
  key: BlockKey;
  /** How far the whole block is from its new place when the move begins. */
  dx: number;
  dy: number;
  /** The same of the box it stands in, which is where its words are. */
  box: Point;
  /** On a phone: from where its words end to the foot of the block over it, where it now stands. */
  head: { top: number; rows: number };
  /** The dots that only slide with it, drawn once, and where each of them ends up. */
  layer: Sprite | null;
  stays: Point[];
  /** Those it gains and loses, at their places in the new block, in the order they come or go. */
  comes: Point[];
  goes: Point[];
};

/** A picture of some dots, no larger than they are, and where it lies on the canvas. */
type Sprite = { picture: HTMLCanvasElement; x: number; y: number };

type Move = {
  /** `arrive`: they cross towards the matches. `leave`: back from them. */
  kind: "arrive" | "leave";
  clock: Clock;
  crossers: Crosser[];
  blocks: Block[];
  /** The matches that stay, unless their size changes, and the ads without a score. */
  still: Sprite[];
  held: Point[];
  /** Matches that stay but take another size: from where, to where. */
  resized: { from: Point; to: Point }[];
  /** A match's width in dots of the mass, past the line: before the move and after it. */
  large: number;
  sizes: [number, number];
  slideFrom: number;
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
  /** A finger chose it: drawn larger, to be seen round the finger. */
  private lifted = false;
  private hovered = -1;
  private colors: FieldColors | null = null;
  private move: Move | null = null;
  /** Where the running move set out from. */
  private before: FieldLayout | null = null;
  private beforeZone: Uint8Array = new Uint8Array(0);
  private frame = 0;
  private index: HitIndex | null = null;
  private listeners: Listeners = {};
  /** The ads the latest change moved, and how much larger they are drawn just now. */
  private marked: readonly number[] = [];
  private swell = 0;
  private pulse = 0;
  private pulseTimer = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    this.ctx = ctx;
    const probe = canvas as HTMLCanvasElement & {
      snapshot?: () => Dots | null;
      drawn?: () => Drawn | null;
    };
    probe.snapshot = () => this.snapshot();
    probe.drawn = () => this.drawn();
  }

  private snapshot(): Dots | null {
    const layout = this.layout;
    if (!layout) return null;
    const x = layout.x.slice();
    const y = layout.y.slice();
    const rest = restGroups(layout.of);
    const group: number[] = Array.from(this.zone, (zone) =>
      zone === ZONE.over ? OVER : zone === ZONE.unscored ? UNSCORED : 0,
    );
    BLOCKS.forEach((key, at) => rest[key].forEach((i) => (group[i] = at)));
    // those crossing stand and count as this frame draws them
    for (const dot of this.move ? this.scene(this.move).loose : []) {
      if (dot.ad < 0 || dot.group === null) continue;
      x[dot.ad] = dot.x;
      y[dot.ad] = dot.y;
      group[dot.ad] = dot.group;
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

  /**
   * Show `layout`, moving there if asked and possible. `onLand` runs when the dots have arrived (at
   * once without motion). Safe to call mid-move: the same ads laid out again go on under their own
   * clock, and any other starts from where things were going.
   */
  setLayout(layout: FieldLayout, zone: Uint8Array, animate: boolean, listeners: Listeners = {}) {
    const moving = this.move;
    const again = moving !== null && this.layout?.of === layout.of;
    const before = again ? this.before : this.layout;
    const beforeZone = again ? this.beforeZone : this.zone;
    const first = this.layout === null;
    const same = this.layout?.of === layout.of;
    this.stop();
    this.listeners = listeners;
    this.layout = layout;
    this.zone = zone;
    this.index = null;

    this.size(1);
    if (first && this.colors) {
      this.drawInParts();
      return;
    }
    if (
      !animate ||
      (same && !again) ||
      !this.colors ||
      !before ||
      before.x.length !== layout.x.length ||
      before.mode !== layout.mode ||
      before.dpr !== layout.dpr
    ) {
      this.draw();
      this.finish();
      return;
    }
    this.before = before;
    this.beforeZone = beforeZone;
    this.move = this.plan(before, beforeZone, layout, zone, again ? moving.clock : clock());
    this.run();
  }

  /** The movement from one layout to the next. */
  private plan(
    before: FieldLayout,
    beforeZone: Uint8Array,
    layout: FieldLayout,
    zone: Uint8Array,
    at: Clock,
  ): Move {
    const lost = before.pile.length > layout.pile.length;
    const kind = lost ? "leave" : "arrive";
    const rest = restGroups(layout.of);
    // those that cross, and the places past the line that they leave or take
    const moved = (lost ? before.pile : layout.pile).filter((i) =>
      lost ? zone[i] !== ZONE.over : beforeZone[i] !== ZONE.over,
    );
    const home = (lost ? layout : before).order;
    const inBlock = new Map<number, BlockKey>();
    for (const key of BLOCKS) for (const i of home[key]) inBlock.set(i, key);
    const movers = BLOCKS.flatMap((key) => moved.filter((i) => inBlock.get(i) === key));
    const stay = Math.min(before.pile.length, layout.pile.length);
    const { lines, step, grain } = layout;
    const place = lost ? layout : before;
    const vacated = { one: new Set(), two: new Set(), more: new Set() } as Record<
      BlockKey,
      Set<number>
    >;
    // past the line the grid the crossing ads have there: before a loss, after a gain
    const side = lost ? before : layout;
    const { mate } = side;
    const resize = before.mate.cells !== layout.mate.cells;
    // where matches that stay keep their size a while, those arriving land beyond them
    const beside =
      resize && !lost
        ? Math.ceil(
            (Math.ceil(stay / before.mate.lines) * before.mate.pitch -
              Math.floor(stay / mate.lines) * mate.pitch) /
              mate.pitch,
          ) * mate.lines
        : 0;
    const lanes = laneSources(
      movers.map((i) => inBlock.get(i)!),
      stay,
      lines,
      mate,
      grain,
    );
    // Rings are packed against the line, and those that were rings set out from their own places:
    // the higher the place, the higher the lane it takes, so that paths stay near level
    const fromRings = movers.some((i) => (lost ? layout : before).ringed.has(i));
    const slotIn = new Map<number, number>();
    for (const key of BLOCKS) home[key].forEach((i, k) => slotIn.set(i, k));
    const height = (i: number) => {
      const own = grain[inBlock.get(i)!].lines;
      return ((slotIn.get(i)! % own) + 0.5) / own;
    };
    const taking = movers.map((i) => i);
    if (fromRings) {
      const down = movers.map((_, n) => n);
      down.sort((a, b) => ((stay + a) % mate.lines) - ((stay + b) % mate.lines) || a - b);
      [...movers]
        .sort((a, b) => height(a) - height(b) || slotIn.get(a)! - slotIn.get(b)!)
        .forEach((i, k) => (taking[down[k]!] = i));
    }
    const flights = taking.map((i, n) => {
      const slot = stay + n;
      const block = inBlock.get(i)!;
      const source = fromRings ? slotIn.get(i)! : lanes[n]!;
      vacated[block].add(source);
      const far = matchSlot(side, slot + Math.max(0, beside));
      const near = blockSlot(place, place.blocks[block], source, block);
      const end = matchSlot(side, slot);
      const ringed = !lost && before.ringed.has(i);
      return { i, block, near, far, ringed, settle: { x: end.x - far.x, y: end.y - far.y } };
    });
    // delayed by the place within its own column past the line: where the places wrap, the two
    // parts set out together and the count climbs without a stop
    const crossers = flights.map(({ i, block, near, far, ringed, settle }, n) => {
      const slot = stay + n;
      const from = Math.max(stay, slot - (slot % mate.lines));
      const to = Math.min(stay + movers.length, slot - (slot % mate.lines) + mate.lines);
      return {
        i,
        block,
        ringed,
        from: lost ? far : near,
        to: lost ? near : far,
        turn: to - from > 1 ? (slot - from) / (to - from - 1) : 0,
        settle,
      };
    });

    const blocks = BLOCKS.map((key): Block => {
      const n0 = before.blocks[key].n;
      const n1 = layout.blocks[key].n;
      const gone = vacated[key];
      const own = grain[key].lines;
      const leave = lost ? 0 : gone.size;
      const join = lost ? gone.size : 0;
      // whole columns (rows) that open or close: the block slides by them
      const shift = (Math.floor(join / own) - Math.floor(leave / own)) * own;
      const origin = layout.blocks[key];
      // where the dots that stay end up, and which places of the new block the others leave to them
      const kept = new Set<number>();
      for (let k = 0; k < n0; k++) if (lost || !gone.has(k)) kept.add(k + shift);
      const wanted = (k: number) => k >= 0 && k < n1 && !(lost && gone.has(k));
      const stays: Point[] = [];
      const comes: Point[] = [];
      const goes: Point[] = [];
      for (const k of kept) (wanted(k) ? stays : goes).push(blockSlot(layout, origin, k, key));
      for (let k = 0; k < n1; k++) {
        if (wanted(k) && !kept.has(k)) comes.push(blockSlot(layout, origin, k, key));
      }
      // they leave from the far end inwards
      goes.reverse();
      const layer = this.sprite(stays, grain[key].dot, (ctx) =>
        this.drawPoints(ctx, stays, TONE[key], grain[key].dot),
      );
      const from = blockSlot(before, before.blocks[key], 0, key);
      const to = blockSlot(layout, origin, shift, key);
      const slides = n0 > 0 && n1 > 0 && step > 0;
      const box = before.blocks[key];
      return {
        n0,
        n1,
        key,
        dx: slides ? from.x - to.x : 0,
        dy: slides ? from.y - to.y : 0,
        box: slides ? { x: box.x - origin.x, y: box.y - origin.y } : { x: 0, y: 0 },
        head: { top: origin.y - WORDS_PX, rows: n1 },
        layer,
        stays,
        comes,
        goes,
      };
    });

    const crossing = new Set(moved);
    const held: Point[] = [];
    const resized: Move["resized"] = [];
    for (let k = 0; k < stay; k++) {
      if (resize) resized.push({ from: matchSlot(before, k), to: matchSlot(layout, k) });
      else held.push(matchSlot(layout, k));
    }
    // two pictures: they lie at the two ends of the field
    const quiet = rest.unscored.filter((i) => !crossing.has(i));
    const still = [
      this.sprite(held, layout.mate.dot, (ctx) =>
        this.drawPoints(ctx, held, "over", layout.mate.dot),
      ),
      this.sprite(
        quiet.filter((i) => layout.size[i]).map((i) => ({ x: layout.x[i]!, y: layout.y[i]! })),
        layout.grain.unscored.dot,
        (ctx) => this.drawDots(ctx, quiet, layout, () => "quiet"),
      ),
    ].filter((sprite) => sprite !== null);
    return {
      kind,
      clock: at,
      crossers,
      blocks,
      still,
      held,
      resized,
      large: mate.cells,
      sizes: [before.mate.cells, layout.mate.cells],
      slideFrom: lost ? 0 : DURATION_MS - SLIDE_MS,
    };
  }

  /** Canvas pixels for each device pixel of the layout while dots move. */
  private flight() {
    return Math.min(1, FLIGHT_DPR / this.layout!.dpr);
  }

  /** Sizes the canvas to `res` of the screen's density; a canvas that changes size is wiped. */
  private size(res: number) {
    const { width, height, dpr } = this.layout!;
    const w = Math.round(width * dpr * res);
    const h = Math.round(height * dpr * res);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private blank(width = this.canvas.width, height = this.canvas.height) {
    const picture = document.createElement("canvas");
    picture.width = width;
    picture.height = height;
    return picture;
  }

  /**
   * What `draw` puts down of dots of up to `dot` device pixels at `points`, as a picture of their
   * own size: a whole canvas copied in every frame of a flight costs a slow phone most of it.
   */
  private sprite(
    points: readonly Point[],
    dot: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ): Sprite | null {
    if (!points.length) return null;
    const { dpr } = this.layout!;
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of points) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    // whole pixels of the flight's canvas, so that the picture is laid on it one to one
    const res = this.flight();
    const x = Math.floor((left * dpr - dot / 2 - 1) * res);
    const y = Math.floor((top * dpr - dot / 2 - 1) * res);
    const picture = this.blank(
      Math.ceil((right * dpr + dot / 2 + 1) * res) - x,
      Math.ceil((bottom * dpr + dot / 2 + 1) * res) - y,
    );
    const ctx = picture.getContext("2d")!;
    ctx.setTransform(res, 0, 0, res, -x, -y);
    draw(ctx);
    return { picture, x, y };
  }

  private copy() {
    const picture = this.blank();
    picture.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return picture;
  }

  /** Dots of one tone at `points`. */
  private drawPoints(
    ctx: CanvasRenderingContext2D,
    points: readonly Point[],
    kind: Kind,
    dot = this.layout!.dot,
  ) {
    const x = Float32Array.from(points, (p) => p.x);
    const y = Float32Array.from(points, (p) => p.y);
    const size = new Uint8Array(points.length).fill(dot);
    this.drawDots(
      ctx,
      points.map((_, i) => i),
      { x, y, size },
      () => kind,
    );
  }

  private run() {
    this.size(this.flight());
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

  setSelected(i: number, lifted = false) {
    // every dot is drawn again, so only for a change
    if (i === this.selected && lifted === this.lifted) return;
    this.lifted = lifted;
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
    // anywhere on a large match's cell finds it
    return this.index.nearest(x, y, Math.max(radius, this.layout.mate.pitch * 0.6));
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
    if (tickTo(move.clock, time) >= DURATION_MS) {
      move.clock.elapsed = DURATION_MS;
      this.paint();
      this.move = null;
      this.draw();
      this.finish();
      return;
    }
    this.paint();
    this.frame = requestAnimationFrame(this.step);
  };

  private kind(layout: FieldLayout, zone: Uint8Array, i: number): Kind {
    if (zone[i] === ZONE.unscored) return "quiet";
    if (zone[i] === ZONE.over) return "over";
    // on offer: it would cross, and is shown where it is
    if (layout.ringed.has(i)) return "ring";
    const need = layout.of.need[i]!;
    return need <= 1 ? "near" : need === 2 ? "two" : "more";
  }

  /** How far a crossing dot has got, from 0 to 1. */
  private gone(move: Move, crosser: Crosser) {
    const start = TURN_MS + STAGGER_MS * crosser.turn + (move.kind === "leave" ? 100 : 0);
    return clamp((move.clock.elapsed - start) / TRAVEL_MS);
  }

  /** Every dot of this frame that is not part of a picture drawn whole. */
  private scene(move: Move) {
    const { mode, lineX, lineY } = this.layout!;
    const { elapsed } = move.clock;
    const slid = ease(clamp((elapsed - move.slideFrom) / SLIDE_MS));
    // those a block gains or loses come and go one by one: before the arrivals need their places,
    // or once those crossing have left theirs
    const after = TURN_MS + STAGGER_MS;
    const paced =
      move.kind === "leave"
        ? clamp(elapsed / after)
        : clamp((elapsed - after) / (DURATION_MS - after));
    const loose: Loose[] = [];
    const phone = mode === "phone";
    const { step, dot: size, dpr } = this.layout!;
    const radius = size / 2 / dpr;
    // the line, and the foot of the block above: nothing below may stand on either
    let floor = phone ? lineY! : 0;
    const words = {} as Record<BlockKey, Point>;
    const pushes = {} as Record<BlockKey, number>;
    const offsets = move.blocks.map((block, at) => {
      const left = 1 - slid;
      const box = { x: block.box.x * left, y: block.box.y * left };
      // a block that the one above (or the line) comes down on goes down with it, words and all
      const push = phone ? Math.max(0, floor - (block.head.top + box.y)) : 0;
      const dx = block.dx * left;
      const dy = block.dy * left + push;
      let foot = -Infinity;
      for (const point of block.stays) foot = Math.max(foot, point.y + dy);
      const fading = (points: readonly Point[], coming: boolean) =>
        points.forEach((point, k) => {
          const due = (k + 0.5) / points.length;
          const share = clamp((paced - due) * 12 + 0.5);
          const alpha = coming ? share : 1 - share;
          if (alpha <= 0) return;
          foot = Math.max(foot, point.y + dy);
          loose.push({
            x: point.x + dx,
            y: point.y + dy,
            kind: TONE[block.key],
            alpha,
            large: this.layout!.grain[block.key].dot / size,
            group: alpha >= 0.5 ? at : null,
            ad: -1,
          });
        });
      fading(block.comes, true);
      fading(block.goes, false);
      words[block.key] = { x: box.x, y: box.y + push };
      pushes[block.key] = push;
      floor = Math.max(block.head.top + box.y + push + WORDS_PX, foot + radius);
      return { x: dx, y: dy };
    });
    const [was, is] = move.sizes;
    for (const { from, to } of move.resized) {
      const large = was + (is - was) * slid;
      const at = between(from, to, slid);
      loose.push({ ...at, kind: "over", alpha: 1, large, group: OVER, ad: -1 });
    }
    const turned = ease(clamp(elapsed / TURN_MS));
    for (const crosser of move.crossers) {
      const share = this.gone(move, crosser);
      // one still in its block goes down with it
      const down = pushes[crosser.block];
      const from =
        move.kind === "arrive" ? { x: crosser.from.x, y: crosser.from.y + down } : crosser.from;
      const flown = between(from, crosser.to, ease(share));
      const settled = move.kind === "arrive" ? slid * ease(share) : 0;
      const at = {
        x: flown.x + crosser.settle.x * settled,
        y: flown.y + crosser.settle.y * settled,
      };
      // it grows as it passes the line
      const past = phone ? lineY! - at.y : at.x - lineX;
      const grown = clamp((past + step) / (2 * step));
      const small = this.layout!.grain[crosser.block].dot / size;
      const dot = { ...at, large: small + (move.large - small) * grown, ad: crosser.i };
      const tone = TONE[crosser.block];
      const home = BLOCKS.indexOf(crosser.block);
      // it counts as a match exactly while it is seen to be one: the whole of it past the line
      const over = past >= radius * dot.large;
      if (move.kind === "arrive") {
        const group = over ? OVER : share <= 0 && turned < 0.5 ? home : CROSSING;
        const was = crosser.ringed ? "ring" : tone;
        loose.push({ ...dot, kind: was, alpha: 1 - turned, group: turned < 1 ? group : null });
        loose.push({ ...dot, kind: "over", alpha: turned, group: turned < 1 ? null : group });
      } else {
        // no accent on the near side: the dot gives it up as soon as it touches the line
        const group = over ? OVER : share >= 1 ? home : CROSSING;
        loose.push({ ...dot, kind: over ? "over" : tone, alpha: 1, group });
      }
    }
    return { loose, offsets, words, down: BLOCKS.map((key) => pushes[key]) };
  }

  private drawn(): Drawn | null {
    const layout = this.layout;
    const move = this.move;
    if (!layout) return null;
    const { lineX, lineY, step } = layout;
    if (!move) {
      const at = this.snapshot()!;
      return {
        dots: at.group.flatMap((group, i) =>
          layout.size[i]
            ? [{ x: at.x[i]!, y: at.y[i]!, group, ad: -1, r: layout.size[i]! / 2 / layout.dpr }]
            : [],
        ),
        offsets: BLOCKS.map(() => ({ x: 0, y: 0 })),
        down: BLOCKS.map(() => 0),
        lineX,
        lineY,
        step,
      };
    }
    const { loose, offsets, down } = this.scene(move);
    const radius = layout.dot / 2 / layout.dpr;
    const still = (point: Point, group: number, r = radius) => {
      return { x: point.x, y: point.y, group, ad: -1, r };
    };
    return {
      dots: [
        ...move.held.map((point) => still(point, OVER, layout.mate.dot / 2 / layout.dpr)),
        ...move.blocks.flatMap((block, at) =>
          block.stays.map((point) =>
            still(
              { x: point.x + offsets[at]!.x, y: point.y + offsets[at]!.y },
              at,
              layout.grain[block.key].dot / 2 / layout.dpr,
            ),
          ),
        ),
        ...loose.flatMap(({ x, y, group, ad, large }) =>
          group === null ? [] : [{ x, y, group, ad, r: radius * large }],
        ),
      ],
      offsets,
      down,
      lineX,
      lineY,
      step,
    };
  }

  private paint() {
    const { ctx } = this;
    const move = this.move!;
    const { dpr, dot } = this.layout!;
    const colors = this.colors!;
    const res = this.flight();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const { picture, x, y } of move.still) ctx.drawImage(picture, x, y);
    const { loose, offsets, words } = this.scene(move);
    const tally = { total: move.held.length, crossed: 0, words, one: 0, two: 0, more: 0 };
    move.blocks.forEach((block, at) => {
      const layer = block.layer;
      if (!layer) return;
      const { x, y } = offsets[at]!;
      // on whole pixels: between two of them a slow phone resamples the whole picture
      const whole = (from: number, by: number) => Math.round(from + by * dpr * res);
      ctx.drawImage(layer.picture, whole(layer.x, x), whole(layer.y, y));
    });
    ctx.setTransform(res, 0, 0, res, 0, 0);
    for (const { x, y, kind, alpha, large, group } of loose) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      if (kind === "ring") {
        const width = Math.max(1, 1.25 * dpr);
        ctx.arc(x * dpr, y * dpr, (dot / 2) * large - width / 2, 0, Math.PI * 2);
        ctx.lineWidth = width;
        ctx.strokeStyle = colors.over;
        ctx.stroke();
      } else {
        ctx.fillStyle = colors[kind];
        ctx.arc(x * dpr, y * dpr, (dot / 2) * large, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (group === OVER) tally.total++;
    }
    // those that have changed sides, by the same measure as the number
    const past = loose.filter((dot) => dot.ad >= 0 && dot.group === OVER).length;
    tally.crossed = move.kind === "arrive" ? past : move.crossers.length - past;
    // a group's count goes from what it held to what it will hold, never under both: by how many of
    // those changing sides have done so
    const done = move.crossers.length ? tally.crossed / move.crossers.length : 1;
    for (const { key, n0, n1 } of move.blocks) tally[key] = Math.round(n0 + (n1 - n0) * done);
    this.listeners.onProgress?.(tally);
    // for tests: written after the listener, so that the page has caught up when this is seen
    this.canvas.dataset.crossed = String(tally.crossed);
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
    this.size(1);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawRange(0, this.layout.x.length);
    this.drawRing();
  }

  private drawRange(from: number, to: number) {
    const layout = this.layout!;
    const ads = Array.from({ length: to - from }, (_, k) => from + k);
    let at = layout;
    if (this.swell) {
      const size = layout.size.slice();
      // a ring stays as it is: nothing has happened to it yet
      for (const i of this.marked) {
        if (!layout.ringed.has(i)) size[i] = Math.min(255, size[i]! * (1 + this.swell));
      }
      at = { ...layout, size };
    }
    this.drawDots(this.ctx, ads, at, (i) => this.kind(layout, this.zone, i));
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
  ) {
    const { dpr } = this.layout!;
    const paths = new Map<Kind, { path: Path2D; dots: number }>();
    const offer = Math.max(1, 1.25 * dpr);
    const fill = (kind: Kind, path: Path2D) => {
      ctx.fillStyle = this.colors![kind === "ring" ? "over" : kind];
      ctx.fill(path);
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
      // those on offer are rings. The middle is wound the other way, out of one fill, which costs
      // a fraction of a stroke
      const inner = dot / 2 - Math.min(offer, dot * 0.4);
      if (kind === "ring" && inner > 0) {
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

  private drawRing() {
    const { colors } = this;
    if (this.hovered !== this.selected) {
      this.circle(this.hovered, 3, [[1, colors!.ink]]);
    }
    const i = this.selected;
    const layout = this.layout!;
    let away = 4;
    if (this.lifted && i >= 0 && i < layout.x.length && layout.size[i]) {
      // the dot itself, drawn large enough to be seen round a finger
      const { dpr } = layout;
      const size = Math.max(layout.size[i]! * 1.8, LIFTED_PX * dpr);
      this.ctx.beginPath();
      this.ctx.arc(layout.x[i]! * dpr, layout.y[i]! * dpr, size / 2, 0, Math.PI * 2);
      const kind = this.kind(layout, this.zone, i);
      this.ctx.fillStyle = colors![kind === "ring" ? "over" : kind];
      this.ctx.fill();
      away = (size - layout.size[i]!) / 2 / dpr + 4;
    }
    this.circle(i, away, [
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
