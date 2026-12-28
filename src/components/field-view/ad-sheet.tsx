"use client";

import { Button } from "@/components/button";
import { MatchBar } from "@/components/match-bar";
import { SOURCES, type FieldPayload } from "@/contract";
import type { FieldModel } from "@/field/model";

const SOURCE_NAMES = { platsbanken: "Platsbanken", greenhouse: "Greenhouse", ashby: "Ashby" };

/**
 * The ad behind one dot, held to the bottom edge so that nothing moves when it
 * opens. Its match bar spans the frame, so the bar's 70 % is the page's line.
 */
export function AdSheet({
  payload,
  model,
  ad,
  owned,
  onAdd,
  onClose,
  ref,
}: {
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
  const have = skills.filter((s) => owned.has(s.slug));
  const missing = skills.filter((s) => !owned.has(s.slug)).sort((a, b) => b.weight - a.weight);
  const id = payload.ids[ad]!;
  const [source, external] = id.split(":");
  return (
    <section
      ref={ref}
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      aria-label="Selected ad"
      className="fixed inset-x-0 bottom-0 z-20 max-h-[60dvh] overflow-y-auto border-t border-ink bg-raised"
    >
      <div className="shell">
        <div className="relative mx-auto max-w-[76rem] pt-2 pb-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink"
          />
          <div className="split">
            <div className="short-side pt-1">
              <h2 className="text-base leading-snug font-bold">{payload.titles[ad]}</h2>
              <p className="text-sm text-ink-2">
                {payload.companies[ad]} · {SOURCE_NAMES[SOURCES[payload.sources[ad]!]!]}
              </p>
            </div>
            <div className="over-side flex flex-col items-start">
              <Button variant="quiet" onClick={onClose}>
                Close
              </Button>
              {source === "platsbanken" && (
                <a
                  href={`https://arbetsformedlingen.se/platsbanken/annonser/${external}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center px-3.5 text-sm font-semibold underline underline-offset-4"
                >
                  Open ad
                </a>
              )}
            </div>
          </div>
          <MatchBar
            have={model.have[ad]!}
            total={model.total[ad]!}
            skillCount={model.skillCount[ad]!}
            className="my-2"
          />
          <div className="relative pr-[30%]">
            {have.length > 0 && (
              <p className="pr-3 text-sm">
                <span className="text-ink-3">You have </span>
                {have.map((s) => s.name).join(", ")}
              </p>
            )}
            {missing.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 pr-3 text-sm">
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
              <p className="text-sm text-ink-3">No known technology named.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
