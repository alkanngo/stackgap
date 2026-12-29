"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { Button } from "@/components/button";
import { MatchBar } from "@/components/match-bar";
import type { FieldPayload } from "@/contract";
import { SOURCE_ORDER } from "@/field/sources";
import { ZONE, type FieldModel } from "@/field/model";

export const SOURCE_NAMES = {
  platsbanken: "Platsbanken",
  greenhouse: "Greenhouse",
  ashby: "Ashby",
};

export const jobPath = (id: string) => `/jobs/${encodeURIComponent(id)}`;

/** On a wide screen: the field short of the line, and the chosen dot, as they stood. */
export type Dock = {
  /** Where the dots of the mass are, which is where no words are. */
  left: number;
  top: number;
  bottom: number;
  /** The line: the card never passes it, so what an added skill brings stays in sight. */
  line: number;
  dot: { x: number; y: number };
};

export function dockOf(main: HTMLElement, dot: Dock["dot"]): Dock {
  const mass = main.querySelector('[data-dots="mass"]')!.getBoundingClientRect();
  const line = main.querySelector("[data-line]")!.getBoundingClientRect().right;
  return { left: mass.left, top: mass.top, bottom: mass.bottom, line, dot };
}

/** The widest the card is, and the clear space between it and its dot. */
const CARD = 440;
const APART = 14;
const EDGE = 8;

/**
 * Left of the line, beside the dot: to whichever side has more room, over the dots and no words
 * where the field is high enough for it.
 */
function place(card: HTMLElement, content: HTMLElement, { left, top, bottom, line, dot }: Dock) {
  const end = line - EDGE;
  const before = Math.min(dot.x - APART, end) - left;
  const after = end - (dot.x + APART);
  const width = Math.min(CARD, Math.max(before, after));
  card.style.width = `${width}px`;
  card.style.left = `${before >= after ? Math.min(dot.x - APART, end) - width : dot.x + APART}px`;
  const height = content.offsetHeight + 2;
  const inField = Math.max(top, Math.min(dot.y - height / 3, bottom - height));
  card.style.top = `${Math.max(EDGE, Math.min(inField, window.innerHeight - EDGE - height))}px`;
  card.style.maxHeight = `calc(100dvh - ${parseFloat(card.style.top) + EDGE}px)`;
}

/** The ad behind one dot, held to the bottom edge so that nothing moves when it opens. */
export function AdSheet({
  payload,
  model,
  ad,
  owned,
  onAdd,
  onClose,
  dock,
  ref,
}: {
  /** On a wide screen: where the card stands. */
  dock?: Dock;
  ref?: React.Ref<HTMLElement>;
  payload: FieldPayload;
  model: FieldModel;
  ad: number;
  owned: ReadonlySet<string>;
  onAdd: (slug: string) => void;
  onClose: () => void;
}) {
  const skills = [];
  for (let k = payload.offsets[ad]!; k < payload.offsets[ad + 1]!; k++) {
    skills.push({ ...payload.skills[payload.skillIndexes[k]!]!, weight: payload.halfWeights[k]! });
  }
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = content.current!.parentElement!;
    if (dock) place(card, content.current!, dock);
    else {
      card.style.top = card.style.left = card.style.width = card.style.maxHeight = "";
    }
  }, [dock, ad]);
  const have = skills.filter((s) => owned.has(s.slug));
  const missing = skills.filter((s) => !owned.has(s.slug)).sort((a, b) => b.weight - a.weight);
  const link =
    "flex min-h-11 items-center text-sm font-semibold underline decoration-edge underline-offset-4 hover:decoration-ink";
  return (
    <section
      ref={ref}
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      aria-label="Selected ad"
      data-number-source="ad"
      style={dock && { right: "auto", bottom: "auto" }}
      className={`fixed inset-x-0 bottom-0 z-30 overflow-y-auto bg-raised shadow-lg ${dock ? "rounded-control border border-ink" : "max-h-[70dvh] border-t border-ink"}`}
    >
      <div ref={content} className={dock ? "px-3" : "shell"}>
        <div className="mx-auto max-w-2xl pt-3 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base leading-snug font-bold wrap-anywhere">
                {payload.titles[ad]}
              </h2>
              <p className="text-sm text-ink-2">
                {payload.companies[ad]} · {SOURCE_NAMES[SOURCE_ORDER[payload.sources[ad]!]!]}
              </p>
            </div>
            <Button variant="quiet" onClick={onClose}>
              Close
            </Button>
          </div>
          {model.zone[ad] === ZONE.unscored ? (
            <p className="my-2 text-sm text-ink-2">
              No score: it names fewer than two skills we track.
            </p>
          ) : (
            <MatchBar
              have={model.have[ad]!}
              total={model.total[ad]!}
              skillCount={model.skillCount[ad]!}
              className="my-2"
            />
          )}
          {have.length > 0 && (
            <p className="text-sm">
              <span className="text-ink-3">You have </span>
              {have.map((s) => s.name).join(", ")}
            </p>
          )}
          {missing.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-ink-3">It also asks for</span>
              {missing.map((s) => (
                <Button
                  key={s.slug}
                  onClick={() => onAdd(s.slug)}
                  aria-label={`Add ${s.name} to your skills`}
                >
                  + {s.name}
                </Button>
              ))}
            </div>
          )}
          {skills.length === 0 && (
            <p className="text-sm text-ink-3">The text names no technology we track.</p>
          )}
          <Link
            href={jobPath(payload.ids[ad]!)}
            prefetch={false}
            replace
            className={`mt-1 ${link}`}
          >
            Ad details
          </Link>
        </div>
      </div>
    </section>
  );
}
