"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Direction } from "./hit";
import {
  blockSizes,
  layoutField,
  TABLET_FROM,
  WIDE_FROM,
  type Box,
  type FieldLayout,
  type Frame,
  type BoxKey,
  type GroupKey,
  type Mode,
} from "./layout";
import { restGroups, type FieldModel } from "./model";
import { FieldRenderer, type FieldColors, type Tally } from "./renderer";

const KEYS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/** The same breakpoints as `.field` in globals.css. */
const mode = (): Mode =>
  window.matchMedia(`(min-width: ${WIDE_FROM}px)`).matches
    ? "wide"
    : window.matchMedia(`(min-width: ${TABLET_FROM}px)`).matches
      ? "tablet"
      : "phone";

/**
 * The boxes the page has laid out for the dots, and where its line stands: the right edge of the
 * element marked `data-line`. All from the top left of `stage`.
 */
function measure(stage: HTMLElement): { frame: Frame; boxes: Box[] } | null {
  const at = stage.getBoundingClientRect();
  if (at.width < 1) return null;
  const boxes = [...stage.querySelectorAll<HTMLElement>("[data-dots]")].flatMap((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    // not shown at this width
    if (width === 0) return [];
    const box: Box = {
      key: element.dataset.dots as BoxKey,
      left: left - at.left,
      top: top - at.top,
      width,
      height,
    };
    return [box];
  });
  const turned = mode() === "phone";
  const line = stage
    .querySelector(turned ? "[data-line-across]" : "[data-line]")!
    .getBoundingClientRect();
  // on a phone the line lies across, over the groups; nothing is right of it
  const lineX = turned ? at.width : line.right - at.left;
  return {
    frame: {
      // the line is the foot of the matches' band
      lineY: turned ? line.bottom - at.top - 1.5 : undefined,
      width: at.width,
      height: at.height,
      lineX,
      dpr: Math.min(3, Math.max(1, window.devicePixelRatio || 1)),
      mode: mode(),
    },
    boxes,
  };
}

function readColors(): FieldColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    near: v("--dot-near"),
    two: v("--dot-short"),
    more: v("--dot-far"),
    over: v("--over-dot"),
    quiet: v("--dot-faint"),
    ink: v("--ink"),
    surface: v("--surface"),
  };
}

/** How far from a dot a finger may come down. */
const TAP = 24;

/** A dot and where it is on the page. */
export type Spot = { ad: number; x: number; y: number };

export type FieldCanvasProps = {
  model: FieldModel;
  label: string;
  /** The ad the keyboard or a click is on, or -1. */
  selected: number;
  onSelect: (ad: number) => void;
  /** A click or Enter on one dot: show that ad. `at` is where the dot is in the window. */
  onOpen: (ad: number, at?: { x: number; y: number }) => void;
  /** A finger near a dot: the nearest one, its group, and that group's dots in reading order. */
  onTap: (ad: number, group: GroupKey, around: Spot[]) => void;
  /** True where the chosen ad was a finger's: its dot is drawn large. */
  lifted: boolean;
  /** The ads that crossed with the latest change, set apart until the next. */
  marked: readonly number[];
  /** The ads the skill on offer would move, and the most any offer would: rings and room. */
  offered: readonly number[];
  reserve: number;
  /** While dots cross the line, what they add up to; null once all are where they belong. */
  onProgress: (model: FieldModel, tally: Tally | null) => void;
  /** True while a sheet covers the field, so that the small note is not shown. */
  covered: boolean;
  describe: (ad: number) => React.ReactNode;
};

/** The dots. It fills its parent; everything written is the parent's business. */
export function FieldCanvas({
  model,
  label,
  selected,
  onSelect,
  onOpen,
  onTap,
  lifted,
  marked: ringed,
  offered,
  reserve,
  onProgress,
  covered,
  describe,
}: FieldCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<FieldRenderer | null>(null);
  const touched = useRef(false);
  const help = useId();
  const [hover, setHover] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [layout, setOwnLayout] = useState<FieldLayout | null>(null);
  /** Measures the page and draws the latest model into it, if anything has changed. */
  const redraw = useRef<(changed: boolean) => void>(() => {});
  const latest = useRef({ model, onProgress, offered, reserve });

  useLayoutEffect(() => {
    const element = host.current!;
    const stage = element.parentElement!;
    const field = new FieldRenderer(canvas.current!);
    renderer.current = field;
    field.setColors(readColors());
    let drawn = "";
    let timer = 0;
    const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (changed: boolean) => {
      const { model, onProgress, offered, reserve } = latest.current;
      let page = measure(stage);
      if (!page) return;
      // the boxes that are as large as what they hold, and then the page as it stands with them
      for (const [key, size] of Object.entries(
        blockSizes(model, { ...page.frame, reserve }, page.boxes),
      )) {
        stage.style.setProperty(`--h-${key}`, `${size}px`);
      }
      page = measure(stage)!;
      page.frame = { ...page.frame, offered, reserve };
      const signature = JSON.stringify(page);
      if (!changed && signature === drawn) return;
      drawn = signature;
      const before = field.current;
      const next = layoutField(model, page.frame, page.boxes, before);
      // only a change of the ads is a movement: a box that moved takes its dots with it at once,
      // as it takes its words
      const animate =
        ((changed && before?.of !== model) || element.dataset.flight === "flying") && !still();
      // on a phone each block's words go where its dots are, for as long as these are not in their
      // places. Side by side they stand where they will end from the start: moved along with their
      // blocks they ran into each other
      const words = (at?: Tally["words"]) => {
        if (page.frame.mode !== "phone") at = undefined;
        for (const head of stage.querySelectorAll<HTMLElement>("[data-group]")) {
          const off = at?.[head.dataset.group as keyof Tally["words"]];
          head.style.setProperty("--words-x", `${off?.x ?? 0}px`);
          head.style.setProperty("--words-y", `${off?.y ?? 0}px`);
        }
      };
      const landed = () => {
        words();
        element.dataset.flight = "landed";
        onProgress(model, null);
      };
      setOwnLayout(next);
      // for what stands beside the field: where the lowest dot over the line ends
      element.dataset.pileBottom = String(
        model.over.reduce((low, i) => Math.max(low, next.y[i]! + next.size[i]! / 2 / next.dpr), 0),
      );
      element.dataset.dotSizes = next.groups
        .map((g) => `${g.key}:${next.size[g.ads[0]!]}`)
        .join(" ");
      element.dataset.flight = "flying";
      field.setLayout(next, model.zone, animate, {
        onProgress: (tally) => {
          words(tally.words);
          onProgress(model, tally);
        },
        // on the first paint the words follow in a task of their own
        onLand: before ? landed : () => (timer = window.setTimeout(landed)),
      });
    };
    // the first paint is heavy: scoring, placing and drawing get a task each
    redraw.current = (changed) => {
      clearTimeout(timer);
      if (field.current) draw(changed);
      else timer = window.setTimeout(() => draw(changed));
    };

    // Tabbing onto the field, which is taller than the screen, must not move the page under it
    let tabbedFrom: number | null = null;
    const onTab = (e: KeyboardEvent) => (tabbedFrom = e.key === "Tab" ? window.scrollY : null);
    const stay = () => {
      const at = tabbedFrom;
      tabbedFrom = null;
      const { top, bottom } = stage.getBoundingClientRect();
      // only where some of the field was in sight already
      const then = window.scrollY - (at ?? 0);
      if (at !== null && top + then < window.innerHeight && bottom + then > 0) {
        // the browser scrolls after the focus, in WebKit a frame or more later
        const back = () => window.scrollTo({ top: at, behavior: "instant" });
        window.addEventListener("scroll", back, { once: true });
        requestAnimationFrame(back);
        window.setTimeout(() => window.removeEventListener("scroll", back), 1000);
      }
    };
    window.addEventListener("keydown", onTab, true);
    element.addEventListener("focus", stay);

    // whatever moves a box resizes the field or one of the blocks above it: also a font that loads
    const again = () => field.current && draw(false);
    const observer = new ResizeObserver(again);
    observer.observe(stage);
    // and the room for the dots follows the words over them, in whatever type they are set
    for (const block of stage.querySelectorAll("[data-flow], [data-dots]")) observer.observe(block);
    document.fonts.addEventListener("loadingdone", again);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => field.setColors(readColors());
    theme.addEventListener("change", recolor);
    // moving the window to a screen of another density does not resize the element
    window.addEventListener("resize", again);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", again);
      theme.removeEventListener("change", recolor);
      window.removeEventListener("resize", again);
      window.removeEventListener("keydown", onTab, true);
      element.removeEventListener("focus", stay);
      field.destroy();
      renderer.current = null;
    };
  }, []);

  const seen = useRef<readonly unknown[]>([]);
  useLayoutEffect(() => {
    // the offer and its room change the layout and are no movement; all in one step with the model
    const changed = [model, onProgress].some((now, k) => now !== seen.current[k]);
    seen.current = [model, onProgress];
    latest.current = { model, onProgress, offered, reserve };
    redraw.current(changed);
  }, [model, onProgress, offered, reserve]);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.current?.setMarked(ringed, !still);
  }, [ringed, layout]);

  // the chosen dot keeps its ring while the pointer is elsewhere, which has a mark of its own
  useEffect(() => renderer.current?.setSelected(selected, lifted), [selected, lifted, layout]);
  useEffect(() => renderer.current?.setHover(hover), [hover, layout]);

  const at = (e: { clientX: number; clientY: number }) => {
    const rect = host.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const inWindow = (ad: number) => {
    const rect = host.current!.getBoundingClientRect();
    const drawn = renderer.current!.current!;
    return { x: rect.left + drawn.x[ad]!, y: rect.top + drawn.y[ad]! };
  };
  const noted = covered ? -1 : hover >= 0 ? hover : focused ? selected : -1;
  const tip = layout && noted >= 0 && layout.size[noted] ? noted : -1;

  /** A press on the field at a place in the window, by a finger or by a mouse. */
  const press = (clientX: number, clientY: number, finger: boolean) => {
    const { x, y } = at({ clientX, clientY });
    setHover(-1);
    if (finger) {
      // dots are too small for a finger: the nearest one, and the sheet steps from there
      const near = renderer.current?.hitTest(x, y, TAP) ?? -1;
      const group = near >= 0 && layout?.groups.find((g) => g.ads.includes(near));
      if (group) {
        // row by row, as the eye reads them, so that a near miss is one step away
        const spots = group.ads.map((ad) => {
          const { x, y } = inWindow(ad);
          return { ad, x, y: y + window.scrollY };
        });
        onTap(
          near,
          group.key,
          spots.sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x),
        );
      }
      return;
    }
    const hit = renderer.current?.hitTest(x, y, 10) ?? -1;
    onSelect(hit);
    onOpen(hit, hit >= 0 ? inWindow(hit) : undefined);
  };

  // a dot always wins: a press on the air about a group's words, within a dot's reach, is the
  // dot's. On the words themselves, or from the keyboard, it is the button's
  const latestPress = useRef(press);
  useEffect(() => {
    latestPress.current = press;
  });
  useEffect(() => {
    const stage = host.current!.parentElement!;
    let finger = false;
    const down = (e: PointerEvent) => (finger = e.pointerType !== "mouse");
    const click = (e: MouseEvent) => {
      const button = (e.target as Element).closest(".group-open");
      if (!button || e.detail === 0) return;
      const words = button.querySelector(".group-head")!.getBoundingClientRect();
      const { clientX: x, clientY: y } = e;
      if (x >= words.left && x <= words.right && y >= words.top && y <= words.bottom) return;
      const from = host.current!.getBoundingClientRect();
      const reach = finger ? TAP : 10;
      if ((renderer.current?.hitTest(x - from.left, y - from.top, reach) ?? -1) < 0) return;
      e.stopPropagation();
      latestPress.current(x, y, finger);
    };
    stage.addEventListener("pointerdown", down, true);
    stage.addEventListener("click", click, true);
    return () => {
      stage.removeEventListener("pointerdown", down, true);
      stage.removeEventListener("click", click, true);
    };
  }, []);

  return (
    <>
      <div
        ref={host}
        data-field
        tabIndex={0}
        role="application"
        aria-roledescription="dot field"
        aria-label={label}
        aria-describedby={help}
        // focus is a whole ring round the field, drawn by the page a little outside its words
        className="absolute inset-0 overflow-hidden cursor-crosshair touch-manipulation focus-visible:outline-none"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setHover(-1);
        }}
        onPointerDown={(e) => (touched.current = e.pointerType !== "mouse")}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const { x, y } = at(e);
          setHover(renderer.current?.hitTest(x, y, 8) ?? -1);
        }}
        onPointerLeave={() => setHover(-1)}
        onClick={(e) => press(e.clientX, e.clientY, touched.current)}
        onKeyDown={(e) => {
          const drawn = (i: number) => !!renderer.current?.current?.size[i];
          // from the pile to the ads nearest the line
          const near = restGroups(model).one.find(drawn);
          const first = model.over.find(drawn) ?? near ?? 0;
          const last = near ?? first;
          const direction = KEYS[e.key];
          if (direction) {
            e.preventDefault();
            setHover(-1);
            onSelect(
              selected < 0 ? first : (renderer.current?.neighbour(selected, direction) ?? first),
            );
          } else if (e.key === "Home" || e.key === "End") {
            e.preventDefault();
            onSelect(e.key === "Home" ? first : last);
          } else if (e.key === "Enter" && selected >= 0) {
            e.preventDefault();
            onOpen(selected, inWindow(selected));
          } else if (e.key === "Escape") {
            setHover(-1);
            onSelect(-1);
            onOpen(-1);
          }
        }}
      >
        <canvas
          ref={canvas}
          aria-hidden="true"
          className="block"
          style={layout ? { width: layout.width, height: layout.height } : undefined}
        />
      </div>
      {tip >= 0 && (
        <div
          aria-hidden="true"
          data-testid="dot-note"
          data-number-source="ad"
          className="pointer-events-none absolute z-20 w-64 rounded-control border border-ink bg-raised px-3 py-2 text-sm shadow-lg"
          style={{
            // on a wide screen never past the line, where the total and the matches by name are
            left: Math.min(
              Math.max(0, layout!.x[tip]! - 128),
              (layout!.mode === "wide" ? layout!.lineX - 8 : layout!.width) - 256,
            ),
            top: layout!.y[tip],
            // under the dot near the top, where above it would cover the totals
            transform:
              layout!.y[tip]! > (layout!.mode === "wide" ? 340 : 240) &&
              layout!.x[tip]! < layout!.lineX
                ? "translateY(calc(-100% - 14px))"
                : "translateY(14px)",
          }}
        >
          {describe(tip)}
        </div>
      )}
      <p id={help} className="sr-only">
        One dot per live job ad. Ads right of the vertical line are over it. Use the arrow keys to
        move between dots, Enter to open an ad, Home and End to jump, Escape to let go. The same
        counts are in the table after the field.
      </p>
    </>
  );
}
