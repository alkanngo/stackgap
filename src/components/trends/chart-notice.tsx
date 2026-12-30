"use client";

import { useEffect, useRef } from "react";

export type Notice = {
  words: string;
  /** The toggle that was used, which the bar must not cover. */
  toggle: Element;
};

/** The element a view of the chart starts at; the heading above it when nothing is drawn. */
const chart = () => document.getElementById("chart") ?? document.getElementById("timeline");

/**
 * The toggles stand far above the chart: a bar at the foot of the screen, on a wide one a small
 * one to the right, says what a toggle did and leads there. It goes once the chart is on the
 * screen.
 */
export function ChartNotice({ notice, onSeen }: { notice: Notice | null; onSeen: () => void }) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = chart();
    if (!notice || !target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Half of the chart, or half a screen of it where the screen is low.
        const enough = Math.min(entry!.boundingClientRect.height, window.innerHeight) / 2;
        if (entry!.isIntersecting && entry!.intersectionRect.height >= enough) onSeen();
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [notice, onSeen]);

  // At the foot, or just over the toggle when it is there, also after a scroll.
  useEffect(() => {
    const el = bar.current;
    if (!notice || !el) return;
    const place = () => {
      const toggle = notice.toggle.getBoundingClientRect();
      el.style.bottom = "";
      const own = el.getBoundingClientRect();
      const covers =
        toggle.bottom > own.top &&
        toggle.top < window.innerHeight &&
        toggle.right > own.left &&
        toggle.left < own.right;
      if (covers) el.style.bottom = `${window.innerHeight - toggle.top + 4}px`;
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [notice]);

  return (
    <div role="status">
      {notice && (
        <div
          ref={bar}
          data-testid="chart-notice"
          className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-ink bg-raised px-4 pb-[env(safe-area-inset-bottom)] text-sm md:right-4 md:bottom-4 md:left-auto md:gap-6 md:rounded-control md:border md:shadow-lg"
        >
          <p className="py-1">{notice.words} </p>
          <a
            href="#chart"
            onClick={(e) => {
              e.preventDefault();
              const target = chart();
              const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              target?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
              target?.focus({ preventScroll: true });
            }}
            className="flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-4"
          >
            View chart
          </a>
        </div>
      )}
    </div>
  );
}
