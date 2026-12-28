/**
 * What verify:layout asks the browser. Each function here runs in the page (page.evaluate), so
 * it can use nothing from outside its own body.
 */
import type { Box, Clip } from "./verify-layout-core";

export interface RawRun {
  text: string;
  /** The whole line fragment, in document coordinates. */
  box: Box;
  lineHeight: number | null;
  clips: Clip[];
  chain: number[];
  stuck: boolean;
}

export interface Probe {
  runs: RawRun[];
  scrollWidth: number;
  clientWidth: number;
  /** Elements that reach past the right edge, to name the cause of a horizontal overflow. */
  wide: { name: string; right: number }[];
}

/** Every text run on screen. Remembers its elements for `hitTest` and `inkUnder`. */
export function collect(): Probe {
  const elements: Element[] = [];
  const ids = new Map<Element, number>();
  const idOf = (element: Element) => {
    let id = ids.get(element);
    if (id === undefined) {
      id = elements.push(element) - 1;
      ids.set(element, id);
    }
    return id;
  };
  const toDocument = (r: DOMRect) => ({
    left: r.left + scrollX,
    top: r.top + scrollY,
    right: r.right + scrollX,
    bottom: r.bottom + scrollY,
  });
  const alpha = (color: string) => {
    if (color === "transparent") return 0;
    const found =
      /\/\s*([\d.]+)(%?)\s*\)$/.exec(color) ?? /^rgba\((?:[^,]+,){3}\s*([\d.]+)()\)$/.exec(color);
    return found ? Number(found[1]) / (found[2] ? 100 : 1) : 1;
  };
  const overflowOf = (value: string) =>
    value === "visible" ? "visible" : value === "auto" || value === "scroll" ? "scroll" : "hidden";

  /** The ancestors that can clip an element, following containing blocks; innermost first. */
  const clipsOf = (element: Element) => {
    const clips: Clip[] = [];
    let ellipsis = false;
    let clamp = false;
    let position = "static";
    for (let at: Element | null = element; at && at !== document.body; at = at.parentElement) {
      if (at === document.documentElement) break;
      const style = getComputedStyle(at);
      // an absolute box escapes ancestors that are not its containing block, a fixed one all
      // that have no transform
      const holds =
        position === "fixed"
          ? style.transform !== "none"
          : position !== "absolute" || style.position !== "static" || style.transform !== "none";
      if (!holds) continue;
      position = style.position;
      ellipsis ||= style.textOverflow === "ellipsis";
      clamp ||= style.getPropertyValue("-webkit-line-clamp") !== "none";
      const x = overflowOf(style.overflowX);
      const y = overflowOf(style.overflowY);
      if ((x === "visible" && y === "visible") || style.display === "inline") continue;
      const rect = at.getBoundingClientRect();
      const left = rect.left + scrollX + at.clientLeft;
      const top = rect.top + scrollY + at.clientTop;
      // the screen reader idiom clips by size; clientWidth of such a box can be 0
      clips.push({
        box: { left, top, right: left + at.clientWidth, bottom: top + at.clientHeight },
        x,
        y,
        ellipsis,
        clamp,
      });
    }
    return clips;
  };

  const runs: RawRun[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const element = node.parentElement;
    const text = node.data.replace(/\s+/g, " ").trim();
    if (!element || !text || element.closest("script, style, noscript, option")) continue;
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const style = getComputedStyle(element);
    if (parseFloat(style.fontSize) < 1) continue;
    const painted = element instanceof SVGElement ? style.fill : style.color;
    if (painted === "none" || alpha(painted) < 0.05) continue;
    let opacity = 1;
    let stuck = false;
    const chain: number[] = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      const s = getComputedStyle(at);
      opacity *= Number(s.opacity);
      stuck ||= s.position === "fixed" || s.position === "sticky";
      chain.push(idOf(at));
    }
    if (opacity < 0.05) continue;
    const range = document.createRange();
    range.setStart(node, node.data.length - node.data.trimStart().length);
    range.setEnd(node, node.data.trimEnd().length);
    const lineHeight = parseFloat(style.lineHeight);
    const clips = clipsOf(element);
    for (const rect of range.getClientRects()) {
      if (rect.width < 1 || rect.height < 1) continue;
      runs.push({
        text,
        box: toDocument(rect),
        lineHeight: Number.isNaN(lineHeight) ? null : lineHeight,
        clips,
        chain,
        stuck,
      });
    }
  }

  const root = document.documentElement;
  const wide: Probe["wide"] = [];
  if (root.scrollWidth > root.clientWidth) {
    for (const element of document.body.querySelectorAll("*")) {
      const right = element.getBoundingClientRect().right + scrollX;
      if (right > root.clientWidth + 0.5 && wide.length < 5) {
        const name = `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`;
        wide.push({ name: name.slice(0, 80), right });
      }
    }
  }
  Object.assign(window, { layoutElements: elements });
  return { runs, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, wide };
}

export interface Target {
  /** The id of the element that holds the text. */
  element: number;
  /** Points in document coordinates. */
  points: [number, number][];
}

/**
 * For each target, what paints over its points, or null. A point is covered only if it is covered
 * at every scroll position tried, so that a sticky header passing over text is no fault.
 */
export function hitTest(targets: Target[]): (string | null)[] {
  const elements = (window as unknown as { layoutElements: Element[] }).layoutElements;
  // text and covers with pointer-events: none must answer too
  const all = document.createElement("style");
  all.textContent = "*, *::before, *::after { pointer-events: auto !important }";
  document.head.append(all);

  const alpha = (color: string) => {
    if (color === "transparent") return 0;
    const found =
      /\/\s*([\d.]+)(%?)\s*\)$/.exec(color) ?? /^rgba\((?:[^,]+,){3}\s*([\d.]+)()\)$/.exec(color);
    return found ? Number(found[1]) / (found[2] ? 100 : 1) : 1;
  };
  /** Would this element hide what is behind it at this point? */
  const paints = (element: Element, x: number, y: number) => {
    const style = getComputedStyle(element);
    for (let at: Element | null = element; at; at = at.parentElement) {
      if (Number(getComputedStyle(at).opacity) < 0.05) return false;
    }
    if (element instanceof SVGElement && !(element instanceof SVGSVGElement)) {
      return (style.fill !== "none" && alpha(style.fill) > 0.3) || style.stroke !== "none";
    }
    // canvases are judged by their ink, not their box
    if (element.matches("img, video, iframe, input, select, textarea")) return true;
    if (alpha(style.backgroundColor) > 0.3 || style.backgroundImage !== "none") return true;
    return [...element.childNodes].some((node) => {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) return false;
      const range = document.createRange();
      range.selectNodeContents(node);
      // only its line box, as in toLineBox: a tight heading's ascent reaches into the line above
      const line = parseFloat(style.lineHeight);
      return [...range.getClientRects()].some((r) => {
        const spare = Number.isNaN(line) ? 0 : Math.max(0, r.height - line) / 2;
        return x >= r.left && x <= r.right && y >= r.top + spare && y <= r.bottom - spare;
      });
    });
  };

  const result = targets.map(({ element, points }) => {
    const own = elements[element]!;
    const covers = points.map(([px, py]) => {
      let cover: string | null = null;
      for (const share of [0.5, 0.2, 0.8]) {
        scrollTo({ left: 0, top: py - innerHeight * share, behavior: "instant" });
        const x = px - scrollX;
        const y = py - scrollY;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        cover = null;
        for (const hit of document.elementsFromPoint(x, y)) {
          if (hit === own || hit.contains(own) || own.contains(hit)) break;
          if (paints(hit, x, y)) {
            const what = hit.textContent?.trim().replace(/\s+/g, " ").slice(0, 40);
            cover = `${hit.tagName.toLowerCase()} "${what ?? ""}"`;
            break;
          }
        }
        if (cover === null) break;
      }
      return cover;
    });
    return covers.find((c) => c !== null) ?? null;
  });
  all.remove();
  scrollTo({ left: 0, top: 0, behavior: "instant" });
  return result;
}

/**
 * For each box (document coordinates), the number of CSS pixels of ink that any canvas has under
 * or over it. Text on its own opaque ground above the canvas hides the ink and counts 0.
 */
export function inkUnder(targets: { element: number; box: Box }[]): number[] {
  const elements = (window as unknown as { layoutElements: Element[] }).layoutElements;
  const canvases = [...document.querySelectorAll("canvas")]
    .filter((canvas) => canvas.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .map((canvas) => ({ canvas, rect: canvas.getBoundingClientRect() }))
    .filter(({ canvas, rect }) => canvas.width > 0 && canvas.height > 0 && rect.width > 0);
  const opaque = (element: Element) => {
    const color = getComputedStyle(element).backgroundColor;
    return color !== "transparent" && !/(\/\s*0?\.[0-8]\d*\)|,\s*0(\.[0-8]\d*)?\))$/.test(color);
  };
  return targets.map(({ element, box }) => {
    let ink = 0;
    for (const { canvas, rect } of canvases) {
      let grounded = false;
      for (let at: Element | null = elements[element]!; at; at = at.parentElement) {
        if (at.contains(canvas)) break;
        grounded ||= opaque(at);
      }
      if (grounded) continue;
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      const left = Math.max(0, Math.round((box.left - rect.left - scrollX) * sx));
      const top = Math.max(0, Math.round((box.top - rect.top - scrollY) * sy));
      const right = Math.min(canvas.width, Math.round((box.right - rect.left - scrollX) * sx));
      const bottom = Math.min(canvas.height, Math.round((box.bottom - rect.top - scrollY) * sy));
      if (right <= left || bottom <= top) continue;
      const { data } = canvas.getContext("2d")!.getImageData(left, top, right - left, bottom - top);
      let painted = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 96) painted++;
      ink += painted / (sx * sy);
    }
    return Math.round(ink);
  });
}
