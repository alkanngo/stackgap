"use client";

import { useLayoutEffect, useRef } from "react";
import { Metric } from "@/components/metric";
import { plural } from "@/lib/plural";

/** One button of the row under the field: a skill, or two that only count together. */
export type Step = {
  key: string;
  name: string;
  /** What the button adds. */
  added: string[];
  count: number;
  /** What the count was counted for. */
  metric:
    | { id: "stack.moved"; params: { skills: string[]; skill: string } }
    | { id: "stack.pair"; params: { skills: string[]; first: string; second: string } }
    | { id: "skill.ads"; params: { skill: string } };
};

/**
 * The row of next steps. A pressed button keeps its place, saying what it did, until the next
 * action; pointing at one (with a pointer that has moved, or the keyboard) shows its ads first.
 */
export function LearnNext({
  title,
  hint,
  steps,
  done,
  busy,
  onTake,
  onSee,
  onPoint,
}: {
  title: string;
  hint: string;
  steps: readonly Step[];
  /** The key of the step just taken. */
  done: string | null;
  /** True while dots are on their way. */
  busy: boolean;
  onTake: (step: Step, at: number) => void;
  onSee: (skill: string) => void;
  onPoint: (step: Step | null) => void;
}) {
  /** Where the last click was: a pointer that has not moved since is not asking anything. */
  const clicked = useRef<{ x: number; y: number } | null>(null);
  /** Rows that have just changed places would take a tap meant for another skill. */
  const moved = useRef({ order: "", at: -Infinity });
  const order = steps.map((step) => step.key).join();
  useLayoutEffect(() => {
    if (moved.current.order === order) return;
    moved.current = { order, at: moved.current.order ? performance.now() : -Infinity };
  }, [order]);
  const tooSoon = (e: React.MouseEvent) => e.detail > 0 && e.timeStamp - moved.current.at < 600;

  return (
    <section data-flow aria-labelledby="learn-next" className="next">
      <div className="next-title">
        <h2 id="learn-next" className="text-sm font-bold">
          {title}
        </h2>
        <p className="text-xs text-ink-2 sm:text-sm">{hint}</p>
      </div>
      <ul aria-label="Skills that move ads over the line" className="next-list">
        {steps.map((step, at) => {
          const taken = step.key === done;
          const skill = step.metric.id === "stack.moved" ? step.metric.params.skill : null;
          return (
            <li key={step.key} data-slot={at} className="field-row">
              <button
                type="button"
                className="field-pill"
                aria-disabled={busy || taken ? true : undefined}
                onClick={(e) => {
                  clicked.current = { x: e.clientX, y: e.clientY };
                  onPoint(null);
                  if (!busy && !taken && !tooSoon(e)) onTake(step, at);
                }}
                onPointerMove={(e) => {
                  const last = clicked.current;
                  if (e.pointerType !== "mouse") return;
                  if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 4) return;
                  clicked.current = null;
                  onPoint(step);
                }}
                onPointerLeave={() => onPoint(null)}
                onFocus={(e) => e.currentTarget.matches(":focus-visible") && onPoint(step)}
                onBlur={() => onPoint(null)}
              >
                <span className="min-w-0 font-bold wrap-anywhere">
                  <span className="sr-only">{taken ? "" : "Add "}</span>
                  {step.name}
                  {taken && " added"}
                </span>
                <span className="next-count">
                  <span
                    // the accent is for what would cross the line only
                    className={step.metric.id === "skill.ads" ? "font-bold" : "font-bold text-over"}
                  >
                    {step.metric.id !== "skill.ads" && "+"}
                    <Metric id={step.metric.id} params={step.metric.params} value={step.count} />
                  </span>{" "}
                  <span className="text-ink-2 max-sm:sr-only">
                    {plural(step.count, "ad", "ads")}
                    {step.metric.id === "skill.ads" && " ask"}
                  </span>
                </span>
              </button>
              {skill !== null && !taken && (
                <button
                  type="button"
                  className="field-see"
                  onClick={(e) => !busy && !tooSoon(e) && onSee(skill)}
                >
                  See{" "}
                  <span className="max-sm:sr-only">
                    the{" "}
                    <Metric id={step.metric.id} params={step.metric.params} value={step.count} />{" "}
                    {plural(step.count, "ad", "ads")}
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
