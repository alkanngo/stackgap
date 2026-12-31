"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/button";
import { SkillCombobox } from "@/components/skill-combobox";
import type { SkillWithAds } from "@/server/skills";
import { Mark } from "./mark";
import { MAX_SKILLS } from "./model";

/** The skills on the chart, each with its remove button, and the box that adds one. */
export function SkillChips({
  selected,
  slots,
  skills,
  also,
  figure,
  loading,
  failed,
  onAdd,
  onRemove,
}: {
  selected: readonly string[];
  slots: ReadonlyMap<string, number>;
  skills: readonly SkillWithAds[];
  /** Skills offered although no live ad names them. */
  also: readonly string[];
  /** A figure in a skill's chip on a phone, where the chart has no room for names. */
  figure: (slug: string) => ReactNode;
  loading: readonly string[];
  failed: (() => void) | null;
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
}) {
  // The list of the combobox is only filled once someone goes to it.
  const [searching, setSearching] = useState(false);
  const names = new Map(skills.map((s) => [s.slug, s.name]));
  return (
    <section aria-label="Choose what to compare" className="pb-2">
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <ul aria-label="Skills on the chart" className="contents">
            {selected.map((slug) => (
              <li
                key={slug}
                className="flex min-h-11 items-center gap-1.5 rounded-control border border-edge bg-raised pl-2.5 text-sm font-semibold md:gap-2 md:pl-3"
              >
                <Mark slot={slots.get(slug) ?? 0} />
                {names.get(slug)}
                {/* A narrow chart has no room for names at its last marks: the chip has both. */}
                <span className="font-normal whitespace-nowrap text-ink-2 md:hidden">
                  {figure(slug)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(slug)}
                  aria-label={`Remove ${names.get(slug)}`}
                  className="-ml-2 flex h-11 w-9 items-center justify-center md:-ml-2 md:w-11 rounded-control text-base font-normal text-ink-2 hover:text-ink"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
          <div
            className="min-w-36 flex-1 sm:w-56 sm:flex-none"
            onFocus={() => setSearching(true)}
            onPointerEnter={() => setSearching(true)}
          >
            {selected.length < MAX_SKILLS ? (
              <SkillCombobox
                label="Add a skill"
                options={searching ? skills : []}
                // A skill no open ad names still has its history.
                also={also}
                owned={new Set(selected)}
                onAdd={onAdd}
                onTakeOver={() => setSearching(true)}
              />
            ) : (
              <p className="text-sm text-ink-2">
                Six skills is the most. Remove one to add another.
              </p>
            )}
          </div>
        </div>
        {/* Over the space under the chips, which so takes none of its own. */}
        <p role="status" className="absolute top-full text-xs text-ink-2">
          {loading.length > 0 && `Loading ${loading.map((s) => names.get(s) ?? s).join(", ")}`}
        </p>
        {failed && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <p className="font-semibold">A line did not load.</p>
            <Button onClick={failed}>Try again</Button>
          </div>
        )}
      </div>
    </section>
  );
}
