"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Metric } from "@/components/metric";
import { formatCount } from "@/lib/format";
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
    | { id: "skill.ads"; params: { skill: string } }
    /** Ads brought to need one skill: a difference of two counts, not a metric of its own. */
    | { id: "closer" };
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
  held,
  settled,
  onRelease,
  busy,
  onTake,
  onSee,
  onPoint,
  tools,
}: {
  title: string;
  hint: string;
  steps: readonly Step[];
  /** The keys of the steps taken, which say so in their slots. */
  done: readonly string[];
  /** True while the row is kept as it was, with what was taken still in its slot. */
  held: boolean;
  /** True once the dots of the last change have landed. */
  settled: boolean;
  onRelease: () => void;
  /** True while dots are on their way. */
  busy: boolean;
  onTake: (step: Step) => void;
  onSee: (skill: string) => void;
  onPoint: (step: Step | null) => void;
  /** What undoes and redoes, at the far end of the heading's line. */
  tools: React.ReactNode;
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
  const section = useRef<HTMLElement>(null);
  /** True while a mouse is over the steps. */
  const pointed = useRef(false);
  // ranked anew once the dots are in, unless the pointer or the keyboard is still on the list
  useEffect(() => {
    if (!held || !settled || pointed.current) return;
    if (section.current!.querySelector("ul :focus-visible")) return;
    onRelease();
  }, [held, settled, onRelease]);
  // a press or the focus anywhere else is the next action
  useEffect(() => {
    if (!held) return;
    const elsewhere = (e: Event) => !section.current!.contains(e.target as Node) && onRelease();
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [held, onRelease]);
  const tooSoon = (e: React.MouseEvent) => e.detail > 0 && e.timeStamp - moved.current.at < 600;

  /** The first skill on offer that has ads of its own to show. */
  const first = steps.flatMap((step) =>
    step.metric.id === "stack.moved" && step.count > 0 && !done.includes(step.key)
      ? [step.metric.params.skill]
      : [],
  )[0];

  // pairs have a row and a name of their own, unless there is nothing but pairs
  const pairAt = steps.findIndex((step) => step.metric.id === "stack.pair");
  const apart = pairAt > 0 ? pairAt : steps.length;

  // the bars compare what each offer would bring over the line
  const gain = (step: Step) =>
    (step.metric.id === "stack.moved" || step.metric.id === "stack.pair") &&
    !done.includes(step.key)
      ? step.count
      : 0;
  const most = Math.max(1, ...steps.map(gain));

  const row = (step: Step, at: number) => {
    const taken = done.includes(step.key);
    return (
      <li
        key={step.key}
        data-slot={at}
        className="field-row"
        // a longer name gets a wider slot; the name alone, so that no slot moves after an add
        data-first={at === 0 || undefined}
        data-long={step.name.length > 18 || undefined}
        style={{ "--grow": Math.max(10, step.name.length) } as React.CSSProperties}
      >
        <button
          type="button"
          className={taken ? "field-pill next-done" : "field-pill"}
          aria-disabled={busy || taken ? true : undefined}
          onClick={(e) => {
            clicked.current = { x: e.clientX, y: e.clientY };
            onPoint(null);
            if (!busy && !taken && !tooSoon(e)) onTake(step);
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
            {/* the plus is drawn by the style sheet: it says "adds" to the eye alone */}
            <span className={taken ? "next-taken" : "next-name"}>{step.name}</span>
            {/* said, where the eye has the check mark */}
            {taken && <span className="sr-only"> added</span>}
          </span>
          <span className="next-count">
            {step.metric.id === "closer" ? (
              step.count > 0 ? (
                <>
                  <span data-number-source="difference" className="font-bold">
                    {formatCount(step.count)}
                  </span>{" "}
                  <span className="text-ink-2">closer</span>
                </>
              ) : taken ? null : (
                <span className="text-ink-3">none on its own</span>
              )
            ) : step.count > 0 ? (
              <>
                <span
                  // the accent is for what would cross the line only
                  className={step.metric.id === "skill.ads" ? "font-bold" : "font-bold text-over"}
                >
                  <Metric id={step.metric.id} params={step.metric.params} value={step.count} />
                </span>{" "}
                <span className="text-ink-2">
                  {step.metric.id !== "skill.ads" && "more "}
                  {plural(step.count, "ad", "ads")}
                </span>
              </>
            ) : taken ? null : (
              <span className="text-ink-3">none on its own</span>
            )}
          </span>
          {gain(step) > 0 && (
            <span
              aria-hidden="true"
              className="next-bar"
              // one length for the largest gain in every box, however wide, so that bars compare
              style={{ width: `${(6 * gain(step)) / most}rem` }}
            />
          )}
        </button>
      </li>
    );
  };

  return (
    <section
      ref={section}
      data-flow
      aria-labelledby="learn-next"
      className="next"
      // a finger leaves as it lifts, so only a mouse's comings and goings mean anything
      onPointerEnter={(e) => e.pointerType === "mouse" && (pointed.current = true)}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        pointed.current = false;
        if (held) onRelease();
      }}
    >
      <div className="next-title">
        <h2 id="learn-next" className="text-sm font-bold">
          {title}
        </h2>
        {hint && (
          <p className={`text-xs text-ink-2 sm:text-sm ${first ? "max-sm:hidden" : ""}`}>{hint}</p>
        )}
        {first && (
          <button
            type="button"
            className="field-see"
            onClick={(e) => !busy && !tooSoon(e) && onSee(first)}
          >
            See which ads
          </button>
        )}
        {tools}
      </div>
      <ul aria-label="Skills that move ads over the 70% line" className="next-list">
        {steps.slice(0, apart).map(row)}
      </ul>
      {apart < steps.length && (
        <>
          <h3 className="next-apart">Two together</h3>
          <ul aria-label="Two together" className="next-list">
            {steps.slice(apart).map((step, at) => row(step, apart + at))}
          </ul>
        </>
      )}
    </section>
  );
}
