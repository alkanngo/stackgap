"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Metric } from "@/components/metric";
import { formatCount } from "@/lib/format";
import { plural } from "@/lib/plural";

/** One button of the row under the field: a skill, or two that only count together. */
/** How long rows that have changed places do not take a tap. */
const SETTLE_MS = 600;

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
 * The row of next steps. A pressed button keeps its place, saying what it did; the way back is
 * the tools' Undo; pointing at one (with a pointer that has moved, or the keyboard) shows its ads first.
 */
export function LearnNext({
  title,
  steps,
  done,
  busy,
  onTake,
  onSee,
  onPoint,
  ringed,
  tools,
}: {
  /** Empty where there is nothing to offer and only the tools stand. */
  title: string;
  steps: readonly Step[];
  /** The key of the step taken, which says so in its slot. */
  done: readonly string[];
  /** True while dots are on their way. */
  busy: boolean;
  onTake: (step: Step) => void;
  onSee: (skill: string) => void;
  onPoint: (step: Step | null) => void;
  /** The key of the step whose ads are drawn as rings: the one pointed at, else the best. */
  ringed: string | undefined;
  /** What undoes and redoes, at the far end of the heading's line. */
  tools: React.ReactNode;
}) {
  /** After a step is pressed the focus goes to the way back: the Undo of the tools. */
  const section = useRef<HTMLElement>(null);
  const pressed = useRef(false);
  /** The slot that was pressed, and where it then stood in the window. */
  const anchor = useRef<{ slot: string; top: number } | null>(null);
  // the new chip may take a line of its own, over the finger: the page goes with what was pressed
  useLayoutEffect(() => {
    const held = anchor.current;
    if (!held) return;
    const slot = section.current?.querySelector(`li[data-slot="${held.slot}"]`);
    const off = slot ? slot.getBoundingClientRect().top - held.top : 0;
    if (off) window.scrollBy({ top: off, behavior: "instant" });
    if (off || done.length > 0) anchor.current = null;
  });
  useLayoutEffect(() => {
    if (!pressed.current || done.length === 0) return;
    pressed.current = false;
    section.current
      ?.querySelector<HTMLButtonElement>(".skills-history button[title=Undo]")
      ?.focus({ preventScroll: true });
  });
  /** Where the last click was: a pointer that has not moved since is not asking anything. */
  const clicked = useRef<{ x: number; y: number } | null>(null);
  /**
   * How wide each slot was when a step was taken: held for as long as the slot says so, so that a
   * longer name ranked into a neighbour's place moves nothing.
   */
  const [widths, setWidths] = useState<number[]>([]);
  useEffect(() => {
    const release = () => setWidths([]);
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, []);
  /**
   * Rows that have just changed places would take a tap meant for another skill. For that long they
   * say that they cannot be taken: a tap is never dropped by one that looks ready for it.
   */
  const order = steps.map((step) => step.key).join();
  const [offers, setRow] = useState({ order, settling: false });
  if (offers.order !== order) setRow({ order, settling: offers.order !== "" });
  useEffect(() => {
    if (!offers.settling) return;
    const later = window.setTimeout(() => setRow({ ...offers, settling: false }), SETTLE_MS);
    return () => window.clearTimeout(later);
  }, [offers]);
  const { settling } = offers;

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
  // the best on offer now, wherever it stands: the step just taken keeps its slot
  const bestAt = steps.findIndex((step) => gain(step) === most);

  const row = (step: Step, at: number) => {
    const taken = done.includes(step.key);
    const width = done.length > 0 ? widths[at] : undefined;
    return (
      <li
        key={step.key}
        data-slot={at}
        className="field-row"
        // a longer name gets a wider slot; the name alone, so that no slot moves after an add
        data-first={at === 0 || undefined}
        data-long={step.name.length > 18 || undefined}
        data-held={width !== undefined || undefined}
        style={
          {
            "--grow": Math.max(10, step.name.length),
            "--held": width === undefined ? undefined : `${width}px`,
          } as React.CSSProperties
        }
      >
        {taken ? (
          // nothing here adds anything, or takes anything back: it only says what was done
          <div className="field-pill next-done">
            <span className="min-w-0 font-bold wrap-anywhere">
              <span className="next-taken">{step.name}</span>
            </span>{" "}
            <span className="next-done-line">added</span>
          </div>
        ) : (
          offer(step, at)
        )}
      </li>
    );
  };

  const offer = (step: Step, at: number) => (
    <button
      type="button"
      className="field-pill"
      data-ringed={step.key === ringed || undefined}
      aria-disabled={busy || settling ? true : undefined}
      onClick={(e) => {
        clicked.current = { x: e.clientX, y: e.clientY };
        onPoint(null);
        // the keyboard stands on the row it chose: only a pointer can be meant for another
        if (busy || (settling && e.detail > 0)) return;
        pressed.current = true;
        const own = e.currentTarget.closest<HTMLElement>("li[data-slot]")!;
        anchor.current = { slot: own.dataset.slot!, top: own.getBoundingClientRect().top };
        const slots = e.currentTarget.closest("section")!.querySelectorAll("li[data-slot]");
        setWidths([...slots].map((slot) => slot.getBoundingClientRect().width));
        onTake(step);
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
      <span className="next-head">
        <span className="min-w-0 font-bold wrap-anywhere">
          <span className="sr-only">Add </span>
          {/* the plus is drawn by the style sheet: it says "adds" to the eye alone */}
          <span className="next-name">{step.name}</span>
        </span>{" "}
        {at === bestAt && (
          // not while another is pointed at, but kept in its place: nothing moves
          <span className="next-best" data-quiet={(ringed && ringed !== step.key) || undefined}>
            Best next
          </span>
        )}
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
          ) : (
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
              <span className="next-more">more </span>
              {plural(step.count, "ad", "ads")}
            </span>
          </>
        ) : (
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
  );

  return (
    <section
      ref={section}
      data-flow
      aria-labelledby={title ? "learn-next" : undefined}
      className="next"
    >
      <div className="next-title">
        {title && (
          <h2 id="learn-next" className="text-sm font-bold">
            {title}
          </h2>
        )}
        {first && (
          <button
            type="button"
            className="field-see"
            aria-disabled={busy || settling ? true : undefined}
            onClick={(e) => !busy && !(settling && e.detail > 0) && onSee(first)}
          >
            See which ads
          </button>
        )}
        {tools}
      </div>
      {/* one row that scrolls sideways on a phone; elsewhere the lists stand on their own */}
      <div className="next-scroll">
        {steps.length > 0 && (
          <ul aria-label="Skills that move ads over the 70% line" className="next-list">
            {steps.slice(0, apart).map(row)}
          </ul>
        )}
        {apart < steps.length && (
          <>
            <h3 className="next-apart">Two together</h3>
            <ul aria-label="Two together" className="next-list">
              {steps.slice(apart).map((step, at) => row(step, apart + at))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
