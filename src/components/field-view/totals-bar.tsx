"use client";

import { useEffect, useRef, useState } from "react";
import { formatCount } from "@/lib/format";

/** The most dots sent flying to the bar: enough to read as many, few enough to follow. */
const FLYERS = 18;
const FLIGHT_MS = 600;
/** The side of a flying dot, as in `.flyer`. */
const DOT = 7;

/** Dots from where a skill was added to the count in the bar. */
function fly(from: DOMRect, to: DOMRect, n: number) {
  for (let i = 0; i < Math.min(n, FLYERS); i++) {
    const dot = document.createElement("span");
    dot.className = "flyer";
    dot.setAttribute("aria-hidden", "true");
    document.body.append(dot);
    const x = from.left + (i % 6) * 8;
    const y = from.top + Math.floor(i / 6) * 8;
    // up from under the number, so that no word of the bar is crossed, and gone on arrival
    const end = to.left + to.width / 2 - DOT / 2;
    dot.animate(
      [
        { transform: `translate(${x}px, ${y}px)`, opacity: 1 },
        { transform: `translate(${end}px, ${to.bottom + DOT}px)`, opacity: 1, offset: 0.75 },
        { transform: `translate(${end}px, ${to.top + to.height / 2 - DOT / 2}px)`, opacity: 0 },
      ],
      { duration: FLIGHT_MS, delay: i * 5, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" },
    ).onfinish = () => dot.remove();
  }
}

/**
 * The two totals held to the top of a phone once the ones on the page have scrolled away, with what
 * the last change did and its way back.
 */
export function TotalsBar({
  watch,
  over,
  short,
  delta,
  onUndo,
  originRef,
}: {
  /** The total on the page: the bar is for when it is out of sight. */
  watch: React.RefObject<HTMLElement | null>;
  over: number;
  short: number;
  delta: number;
  onUndo: (() => void) | null;
  /** Where the dots of the last change set out from, read once. */
  originRef: React.RefObject<DOMRect | null>;
}) {
  const [away, setAway] = useState(false);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const target = watch.current;
    if (!target) return;
    // away once most of it has left by the top: by then the number cannot be read
    const seen = new IntersectionObserver(
      ([entry]) => setAway(entry!.intersectionRatio < 0.5 && entry!.boundingClientRect.top < 0),
      { threshold: 0.5 },
    );
    seen.observe(target);
    return () => seen.disconnect();
  }, [watch]);

  useEffect(() => {
    const from = originRef.current;
    originRef.current = null;
    if (!from || !away || delta <= 0 || !count.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    fly(from, count.current.getBoundingClientRect(), delta);
  }, [over, delta, away, originRef]);

  if (!away) return null;
  return (
    <div role="group" aria-label="Totals" data-number-source="/api/field" className="totals-bar">
      <div className="shell flex min-h-12 items-center gap-x-3 text-sm">
        <span className="whitespace-nowrap text-over">
          <span ref={count} className="narrow text-xl font-bold">
            {formatCount(over)}
          </span>{" "}
          over the line
        </span>
        <span className="border-l-[1.5px] border-line pl-3 whitespace-nowrap text-ink-2">
          <span className="narrow text-base font-bold">{formatCount(short)}</span> short
        </span>
        <span className="ml-auto flex items-center gap-1 whitespace-nowrap">
          {delta !== 0 && (
            <strong className="text-over">
              {delta > 0 ? "+" : "−"}
              {formatCount(Math.abs(delta))}
            </strong>
          )}
          {onUndo && (
            <button
              type="button"
              aria-label="Undo from the bar"
              onClick={onUndo}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center font-semibold underline underline-offset-4"
            >
              Undo
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
