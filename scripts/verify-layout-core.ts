/** The geometry of verify:layout, free of the browser so that it can be unit tested. */

/** In CSS pixels from the top left of the document. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Overlaps, protrusions and ink of no more than this are not faults. */
export const TOLERANCE = 2;

export const width = (b: Box) => b.right - b.left;
export const height = (b: Box) => b.bottom - b.top;

/** The common part of two boxes, or null when they share no area. */
export function intersect(a: Box, b: Box): Box | null {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return width(box) > 0 && height(box) > 0 ? box : null;
}

/** Two boxes collide when they share more than the tolerance in both directions. */
export function collide(a: Box, b: Box): boolean {
  const both = intersect(a, b);
  return both !== null && width(both) > TOLERANCE && height(both) > TOLERANCE;
}

/**
 * A Range rect is as tall as the font's ascent and descent, which is more than the line when the
 * line height is tight: two lines of one paragraph would then "overlap". Cut it to its line box,
 * which is centred on it.
 */
export function toLineBox(box: Box, lineHeight: number | null): Box {
  if (lineHeight === null || height(box) <= lineHeight) return box;
  const spare = (height(box) - lineHeight) / 2;
  return { ...box, top: box.top + spare, bottom: box.bottom - spare };
}

export interface Clip {
  /** The padding box of an ancestor that hides what leaves it. */
  box: Box;
  x: "hidden" | "scroll" | "visible";
  y: "hidden" | "scroll" | "visible";
  /** The text may be shortened here: an ellipsis across, a line clamp down. */
  ellipsis: boolean;
  clamp: boolean;
}

/**
 * What is left of a text box inside its clipping ancestors (innermost first), and whether any of
 * them cut it without saying so. `visible` is null when nothing of it can be seen.
 */
export function clipText(box: Box, clips: Clip[]): { visible: Box | null; cut: boolean } {
  let visible: Box | null = box;
  let cut = false;
  // once inside something that scrolls, the rest can be reached by scrolling it
  let scrollsX = false;
  let scrollsY = false;
  for (const clip of clips) {
    // a box of one pixel is the screen reader idiom: nothing of it is meant to be seen
    if (width(clip.box) <= 1 || height(clip.box) <= 1) {
      if (clip.x !== "visible" || clip.y !== "visible") return { visible: null, cut: false };
    }
    if (clip.x !== "visible" && visible) {
      const out = Math.max(clip.box.left - visible.left, visible.right - clip.box.right);
      if (clip.x === "hidden" && !scrollsX && !clip.ellipsis && out > TOLERANCE) cut = true;
      const left = Math.max(visible.left, clip.box.left);
      const right = Math.min(visible.right, clip.box.right);
      visible = right > left ? { ...visible, left, right } : null;
    }
    if (clip.y !== "visible" && visible) {
      const out = Math.max(clip.box.top - visible.top, visible.bottom - clip.box.bottom);
      if (clip.y === "hidden" && !scrollsY && !clip.clamp && out > TOLERANCE) cut = true;
      const top = Math.max(visible.top, clip.box.top);
      const bottom = Math.min(visible.bottom, clip.box.bottom);
      visible = bottom > top ? { ...visible, top, bottom } : null;
    }
    scrollsX ||= clip.x === "scroll";
    scrollsY ||= clip.y === "scroll";
  }
  return { visible, cut };
}

export interface Run {
  text: string;
  box: Box;
  /** The element that holds the text, then its ancestors. */
  chain: number[];
  /** In a fixed or sticky layer, which passes over the page as it scrolls. */
  stuck: boolean;
}

/** One element is the other, or inside it. */
export const related = (a: Run, b: Run) =>
  a.chain.includes(b.chain[0]!) || b.chain.includes(a.chain[0]!);

/** Every pair of text runs of unrelated elements that collide. */
export function findOverlaps<R extends Run>(runs: R[]): [R, R][] {
  const sorted = [...runs].sort((a, b) => a.box.top - b.box.top);
  const found: [R, R][] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.box.top >= a.box.bottom) break;
      if (a.stuck === b.stuck && !related(a, b) && collide(a.box, b.box)) found.push([a, b]);
    }
  }
  return found;
}

/** Points to hit test over a text box: five across, three down, all a little inside it. */
export function samplePoints(box: Box): [number, number][] {
  const at = (from: number, to: number, shares: number[]) =>
    shares.map((share) => from + Math.min(1, (to - from) / 2) + share * Math.max(0, to - from - 2));
  const points: [number, number][] = [];
  for (const y of at(box.top, box.bottom, [0.25, 0.5, 0.75])) {
    for (const x of at(box.left, box.right, [0, 0.25, 0.5, 0.75, 1])) points.push([x, y]);
  }
  return points;
}
