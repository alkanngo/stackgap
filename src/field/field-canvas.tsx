"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Direction } from "./hit";
import {
  layoutField,
  TABLET_FROM,
  WIDE_FROM,
  type Box,
  type FieldLayout,
  type Frame,
  type GroupKey,
  type Mode,
} from "./layout";
import type { FieldModel } from "./model";
import { FieldRenderer, type FieldColors } from "./renderer";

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

/** Whether the words above a box read from the left. */
const isStart = (box: Element) => {
  const label = box.previousElementSibling;
  return !!label && getComputedStyle(label).textAlign !== "right";
};

/**
 * The boxes the page has laid out for the dots, and where its line stands: the right edge of the
 * element marked `data-line`. All from the top left of `stage`.
 */
function measure(stage: HTMLElement): { frame: Frame; boxes: Box[] } | null {
  const at = stage.getBoundingClientRect();
  if (at.width < 1) return null;
  const boxes = [...stage.querySelectorAll<HTMLElement>("[data-dots]")].map((element): Box => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return {
      key: element.dataset.dots as GroupKey,
      left: left - at.left,
      top: top - at.top,
      width,
      height,
      start: isStart(element),
    };
  });
  return {
    frame: {
      width: at.width,
      height: at.height,
      lineX: stage.querySelector("[data-line]")!.getBoundingClientRect().right - at.left,
      dpr: Math.min(3, Math.max(1, window.devicePixelRatio || 1)),
      mode: mode(),
    },
    boxes,
  };
}

/** Air kept under the field, so that a change of skills seldom moves what follows it. */
const SLACK = 16;

function readColors(): FieldColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    short: v("--dot-short"),
    over: v("--over-dot"),
    quiet: v("--dot-quiet"),
    ink: v("--ink"),
    surface: v("--surface"),
    newOver: v("--dot-new"),
    far: v("--dot-far"),
  };
}

export type FieldCanvasProps = {
  model: FieldModel;
  label: string;
  /** The ad the keyboard or a click is on, or -1. */
  selected: number;
  onSelect: (ad: number) => void;
  /** A click or Enter on one dot: show that ad. */
  onOpen: (ad: number) => void;
  /** A finger on a group of dots, which are too small to pick one by one. */
  onGroup: (key: GroupKey) => void;
  /** While they are on their way: the share of the crossing ones that have arrived. */
  onProgress: (model: FieldModel, share: number) => void;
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
  onGroup,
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
  const latest = useRef({ model, onProgress });

  useLayoutEffect(() => {
    const element = host.current!;
    const stage = element.parentElement!;
    const field = new FieldRenderer(canvas.current!);
    renderer.current = field;
    field.setColors(readColors());
    let drawn = "";
    let width = 0;
    let timer = 0;
    let tallest = 0;

    const draw = (changed: boolean) => {
      const { model, onProgress } = latest.current;
      if (width !== stage.clientWidth) {
        width = stage.clientWidth;
        tallest = 0;
      }
      // a change of skills never pulls up what follows the field
      // the room is held by a margin, which the grid's rows do not share; on the first paint a
      // little more is taken, below the fold, for the few rows a change may add
      const { height } = stage.getBoundingClientRect();
      tallest = Math.max(height + (tallest ? 0 : SLACK), tallest);
      stage.style.marginBottom = `${tallest - height}px`;
      const page = measure(stage);
      if (!page) return;
      const signature = JSON.stringify(page);
      if (!changed && signature === drawn) return;
      drawn = signature;
      const before = field.current;
      const next = layoutField(model, page.frame, page.boxes, before);
      const animate =
        (changed || element.dataset.flight === "flying") &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const landed = () => (element.dataset.flight = "landed");
      setOwnLayout(next);
      element.dataset.flight = "flying";
      field.setLayout(next, model.zone, animate, {
        onProgress: (share) => onProgress(model, share),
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

    // whatever moves a box resizes the field or one of the blocks above it: also a font that loads
    const again = () => field.current && draw(false);
    const observer = new ResizeObserver(again);
    observer.observe(stage);
    for (const block of stage.querySelectorAll("[data-flow]")) observer.observe(block);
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
      field.destroy();
      renderer.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    latest.current = { model, onProgress };
    redraw.current(true);
  }, [model, onProgress]);

  // the pointer wins over the keyboard's dot
  const marked = hover >= 0 ? hover : selected;
  useEffect(() => renderer.current?.setSelected(marked), [marked, layout]);

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = host.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const noted = covered ? -1 : hover >= 0 ? hover : focused ? selected : -1;
  const tip = layout && noted >= 0 && noted < layout.x.length ? noted : -1;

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
        // focus is two level bars, above and below: an outline would draw two more upright rules
        className="absolute inset-0 overflow-hidden cursor-crosshair touch-manipulation focus-visible:shadow-[inset_0_3px_0_var(--ink),inset_0_-3px_0_var(--ink)] focus-visible:outline-none"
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
        onClick={(e) => {
          const { x, y } = at(e);
          setHover(-1);
          if (touched.current) {
            const group = layout?.groups.find(
              (g) => g.ads.length > 0 && x >= g.left && x < g.right && y >= g.top && y < g.bottom,
            );
            if (group) onGroup(group.key);
            return;
          }
          const hit = renderer.current?.hitTest(x, y, 10) ?? -1;
          onSelect(hit);
          onOpen(hit);
        }}
        onKeyDown={(e) => {
          const first = model.over[0] ?? model.rows[0]?.ads[0] ?? 0;
          const last = model.rows[0]?.ads[0] ?? first;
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
            onOpen(selected);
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
            left: Math.min(Math.max(0, layout!.x[tip]! - 128), layout!.width - 256),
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
