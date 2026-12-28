"use client";

import { useLayoutEffect, useRef } from "react";
import { fill } from "@/field/layout";

/** The most dots sent flying at once: enough to read as many, few enough to follow. */
const FLYERS = 60;
const FLIGHT_MS = 780;
const STAGGER_MS = 260;
/** The widest grid step, as in the rows of a phone. */
const STEP = 8;
/** The side of a flying dot, as in `.flyer`. */
const DOT = 7;

export type Point = { x: number; y: number };

type Grid = { cols: number; step: number; dot: number };

function gridOf(canvas: HTMLCanvasElement, n: number, dpr: number): Grid {
  const { width, height } = canvas;
  const { step, cols } = fill(n, width, height, STEP * dpr, dpr);
  return { cols, step, dot: Math.max(2, Math.round(step * 0.82)) };
}

/**
 * The ads over the line as a small pile under their number, in the head that stays on a phone's
 * screen: the dots that cross fly up to it from where they were.
 */
export function PhonePile({
  n,
  departedRef,
  onOpen,
}: {
  n: number;
  /** Where the dots of the last change were in the window, read once. */
  departedRef: React.RefObject<Point[] | null>;
  onOpen: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const element = canvas.current!;
    let flyers: HTMLElement[] = [];
    let landed = n;
    const draw = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width === 0) return;
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      const ctx = element.getContext("2d")!;
      const { cols, step, dot } = gridOf(element, n, dpr);
      ctx.fillStyle = getComputedStyle(element).color;
      ctx.beginPath();
      for (let i = 0; i < landed; i++) {
        const x = (i % cols) * step + dot / 2;
        const y = Math.floor(i / cols) * step + dot / 2;
        ctx.moveTo(x + dot / 2, y);
        ctx.arc(x, y, dot / 2, 0, Math.PI * 2);
      }
      ctx.fill();
      element.dataset.dotsDrawn = String(landed);
    };

    const from = departedRef.current;
    departedRef.current = null;
    const box = element.getBoundingClientRect();
    if (from && box.width > 0) {
      const sent = from.slice(0, Math.min(FLYERS, n));
      // those sent take the last places, and are drawn there as they arrive
      landed = n - sent.length;
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      const scaled = { width: box.width * dpr, height: box.height * dpr } as HTMLCanvasElement;
      const { cols, step, dot } = gridOf(scaled, n, dpr);
      flyers = sent.map((start, k) => {
        const flyer = document.createElement("span");
        flyer.className = "flyer";
        flyer.setAttribute("aria-hidden", "true");
        document.body.append(flyer);
        const place = landed + k;
        const x = box.left + ((place % cols) * step + dot / 2) / dpr - DOT / 2;
        const y = box.top + (Math.floor(place / cols) * step + dot / 2) / dpr - DOT / 2;
        flyer.animate(
          [
            { transform: `translate(${start.x - DOT / 2}px, ${start.y - DOT / 2}px)` },
            { transform: `translate(${x}px, ${y}px) scale(${dot / dpr / DOT})` },
          ],
          {
            duration: FLIGHT_MS,
            delay: (STAGGER_MS * k) / sent.length,
            easing: "cubic-bezier(0.45, 0, 0.25, 1)",
            fill: "both",
          },
        ).onfinish = () => {
          flyer.remove();
          landed += 1;
          draw();
        };
        return flyer;
      });
    }
    draw();

    const observer = new ResizeObserver(draw);
    observer.observe(element);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    theme.addEventListener("change", draw);
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", draw);
      for (const flyer of flyers) {
        flyer.getAnimations().forEach((a) => a.cancel());
        flyer.remove();
      }
    };
  }, [n, departedRef]);

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={n === 0}
      aria-label="List the ads over the line"
      className="head-pile"
    >
      <canvas ref={canvas} aria-hidden="true" data-phone-pile />
    </button>
  );
}
