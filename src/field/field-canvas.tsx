"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Metric } from "@/components/metric";
import type { Direction } from "./hit";
import { LAYOUTS, type FieldLayout, type Note, type Variant } from "./layout";
import type { FieldModel } from "./model";
import { FieldRenderer, type FieldColors } from "./renderer";

const KEYS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

function readColors(): FieldColors {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    short: v("--dot-short"),
    over: v("--over-dot"),
    quiet: v("--dot-quiet"),
    ink: v("--ink"),
    surface: v("--surface"),
  };
}

export type FieldCanvasProps = {
  model: FieldModel;
  variant: Variant;
  /** Names the skill of a lane, by skill index. */
  skillName: (skill: number) => string;
  label: string;
  /** The ad the keyboard or a tap is on, or -1. */
  selected: number;
  onSelect: (ad: number) => void;
  /** A click, a tap or Enter: show the whole ad. */
  onOpen: (ad: number) => void;
  /** True while the whole ad is shown, so that the small note is not. */
  opened: boolean;
  /** Where the keyboard starts and where Home and End go. */
  first: number;
  last: number;
  /** The note beside a dot the pointer or the arrow keys are on. */
  describe: (ad: number) => React.ReactNode;
  preview: Uint8Array | null;
  onLane: (skill: number) => void;
  onLanePreview: (skill: number | null) => void;
  /** Height of the field; fixed by CSS so nothing shifts when it draws. */
  className?: string;
};

export function FieldCanvas({
  model,
  variant,
  skillName,
  label,
  selected,
  onSelect,
  onOpen,
  opened,
  first,
  last,
  describe,
  preview,
  onLane,
  onLanePreview,
  className = "h-[27rem] sm:h-[31rem]",
}: FieldCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<FieldRenderer | null>(null);
  const drawnSize = useRef("");
  const help = useId();
  const [hover, setHover] = useState(-1);
  const [tip, setTip] = useState<{ ad: number; x: number; y: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const element = host.current!;
    const field = new FieldRenderer(canvas.current!);
    renderer.current = field;
    drawnSize.current = "";
    field.setColors(readColors());
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width < 1 || height < 1) return;
      field.resize(width, height, window.devicePixelRatio || 1);
      setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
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

  const layout: FieldLayout | null = useMemo(
    () => (size ? LAYOUTS[variant](model, size.width, size.height) : null),
    [model, variant, size],
  );

  useLayoutEffect(() => {
    if (!layout) return;
    const key = `${variant}:${layout.width}x${layout.height}`;
    const still =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches || drawnSize.current !== key;
    renderer.current?.setLayout(layout, model.zone, !still);
    drawnSize.current = key;
  }, [layout, model, variant]);

  // the pointer wins over the keyboard's dot; a dot that no longer exists is none
  const marked = hover >= 0 ? hover : selected;
  useEffect(() => {
    renderer.current?.setSelected(marked);
    const at = marked >= 0 ? renderer.current?.position(marked) : null;
    setTip(at ? { ad: marked, ...at } : null);
  }, [marked, layout]);
  useEffect(() => renderer.current?.setPreview(preview), [preview, layout]);

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const box = host.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  return (
    <div className={`relative w-full ${className}`}>
      <div
        ref={host}
        tabIndex={0}
        role="application"
        aria-roledescription="dot field"
        aria-label={label}
        aria-describedby={help}
        className="absolute inset-0 cursor-crosshair touch-manipulation focus-visible:outline-offset-8"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const { x, y } = at(e);
          setHover(renderer.current?.hitTest(x, y, 10) ?? -1);
        }}
        onPointerLeave={() => setHover(-1)}
        onClick={(e) => {
          const { x, y } = at(e);
          const hit = renderer.current?.hitTest(x, y, 22) ?? -1;
          setHover(-1);
          onSelect(hit);
          onOpen(hit);
        }}
        onKeyDown={(e) => {
          const direction = KEYS[e.key];
          if (direction) {
            e.preventDefault();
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
            onSelect(-1);
            onOpen(-1);
          }
        }}
      >
        <canvas ref={canvas} aria-hidden="true" className="block size-full" />
      </div>
      {tip && !(opened && hover < 0) && layout && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 w-64 rounded-control border border-ink bg-raised px-3 py-2 text-sm shadow-lg"
          style={{
            left: Math.min(Math.max(0, tip.x - 128), layout.width - 256),
            top: tip.y,
            transform: tip.y > 120 ? "translateY(calc(-100% - 14px))" : "translateY(14px)",
          }}
        >
          {describe(tip.ad)}
        </div>
      )}
      <p id={help} className="sr-only">
        One dot per live job ad. Ads on the right of the vertical line match 70 % or more of their
        skills. Use the arrow keys to move between dots, Enter to open an ad, Home and End to jump,
        Escape to let go.
      </p>
      {layout?.notes.map((note) => (
        <FieldNote
          key={note.id}
          note={note}
          width={layout.width}
          skillName={skillName}
          onLane={onLane}
          onLanePreview={onLanePreview}
        />
      ))}
    </div>
  );
}

function FieldNote({
  note,
  width,
  skillName,
  onLane,
  onLanePreview,
}: {
  note: Note;
  width: number;
  skillName: (skill: number) => string;
  onLane: (skill: number) => void;
  onLanePreview: (skill: number | null) => void;
}) {
  if (note.kind === "lane") {
    return (
      <button
        type="button"
        onClick={() => {
          onLanePreview(null);
          onLane(note.skill);
        }}
        onPointerEnter={() => onLanePreview(note.skill)}
        onPointerLeave={() => onLanePreview(null)}
        onFocus={() => onLanePreview(note.skill)}
        onBlur={() => onLanePreview(null)}
        className="group absolute flex h-11 items-center justify-end gap-2 pl-4 text-sm whitespace-nowrap"
        style={{ right: width - note.x, top: note.y }}
      >
        <span className="font-semibold underline decoration-edge underline-offset-4 group-hover:decoration-ink">
          + {skillName(note.skill)}
        </span>
        <span className="text-ink-2">
          <Metric id="field.lane" value={note.count} />
          <span className="sr-only"> ads would cross the line</span>
        </span>
      </button>
    );
  }
  const shift = { left: "0", center: "-50%", right: "-100%" }[note.align];
  return (
    <p
      className={`narrow pointer-events-none absolute text-xs whitespace-nowrap ${
        note.tone === "over" ? "font-bold text-over" : "text-ink-2"
      }`}
      style={{ left: note.x, top: note.y, transform: `translateX(${shift})` }}
    >
      {note.kind === "label" ? (
        note.text
      ) : (
        <>
          {note.before}
          <Metric id={note.metric} value={note.value} />
          {note.after}
        </>
      )}
    </p>
  );
}
