"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Direction } from "./hit";
import {
  layoutField,
  TABLET_FROM,
  WIDE_FROM,
  type FieldLayout,
  type GroupKey,
  type Screen,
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
const mode = () =>
  window.matchMedia(`(min-width: ${WIDE_FROM}px)`).matches
    ? "wide"
    : window.matchMedia(`(min-width: ${TABLET_FROM}px)`).matches
      ? "tablet"
      : "phone";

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
    newShort: v("--ink"),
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
  /** The layout now on screen, for placing words beside the dots. */
  onLayout: (layout: FieldLayout) => void;
  /** The dots of `model` have arrived. */
  onLand: (model: FieldModel) => void;
  /** Where the words beside the field end, in viewport pixels, read as they are now. */
  wordsBottom: () => number;
  /** While they are on their way: the share of the crossing ones that have arrived. */
  onProgress: (model: FieldModel, share: number) => void;
  /** True while a sheet covers the field, so that the small note is not shown. */
  covered: boolean;
  describe: (ad: number) => React.ReactNode;
  /** Ads that the skill under the pointer would move. */
  preview: number[];
};

/** The dots. It fills its parent; everything written is the parent's business. */
export function FieldCanvas({
  model,
  label,
  selected,
  onSelect,
  onOpen,
  onGroup,
  onLayout,
  onLand,
  onProgress,
  covered,
  wordsBottom,
  describe,
  preview,
}: FieldCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<FieldRenderer | null>(null);
  const touched = useRef(false);
  const help = useId();
  const [hover, setHover] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [box, setBox] = useState<Screen | null>(null);
  const [layout, setOwnLayout] = useState<FieldLayout | null>(null);

  useLayoutEffect(() => {
    const element = host.current!;
    const field = new FieldRenderer(canvas.current!);
    renderer.current = field;
    field.setColors(readColors());
    const measure = () => {
      const { width } = element.getBoundingClientRect();
      if (width < 1) return;
      const next: Screen = {
        width,
        dpr: Math.min(3, Math.max(1, window.devicePixelRatio || 1)),
        mode: mode(),
      };
      setBox((old) =>
        old?.width === next.width && old.dpr === next.dpr && old.mode === next.mode ? old : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => field.setColors(readColors());
    theme.addEventListener("change", recolor);
    // moving the window to a screen of another density does not resize the element
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", recolor);
      window.removeEventListener("resize", measure);
      field.destroy();
      renderer.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (!box || !renderer.current) return;
    // those already over the line keep their places, so the new ones arrive beside them
    const before = renderer.current.current;
    let timer = 0;
    const show = () => {
      // read now, with the chips of this very stack in place
      const words = wordsBottom() - host.current!.getBoundingClientRect().top;
      const next = layoutField(
        model,
        { ...box, words },
        before?.width === box.width ? before : null,
      );
      const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setOwnLayout(next);
      onLayout(next);
      const element = host.current!;
      const landed = () => {
        element.dataset.flight = "landed";
        onLand(model);
      };
      element.dataset.flight = "flying";
      renderer.current!.setLayout(next, model.zone, animate, {
        onProgress: (share) => onProgress(model, share),
        // on the first paint the words follow in a task of their own
        onLand: before ? landed : () => (timer = window.setTimeout(landed)),
      });
    };
    // the first paint is heavy: scoring, placing and drawing get a task each
    if (before) show();
    else timer = window.setTimeout(show);
    return () => clearTimeout(timer);
  }, [box, model, onLayout, onLand, onProgress, wordsBottom]);

  // the pointer wins over the keyboard's dot
  const marked = hover >= 0 ? hover : selected;
  useEffect(() => renderer.current?.setSelected(marked), [marked, layout]);
  useEffect(() => renderer.current?.setPreview(preview), [preview, layout]);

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
        tabIndex={0}
        role="application"
        aria-roledescription="dot field"
        aria-label={label}
        aria-describedby={help}
        // focus is two level bars, above and below: an outline would draw two more upright rules
        className="absolute inset-0 cursor-crosshair touch-manipulation focus-visible:shadow-[inset_0_3px_0_var(--ink),inset_0_-3px_0_var(--ink)] focus-visible:outline-none"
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
              layout!.y[tip]! > (layout!.mode === "wide" ? 340 : 240)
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
