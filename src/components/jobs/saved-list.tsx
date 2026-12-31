"use client";

import { useState } from "react";
import { buttonClass } from "@/components/button";
import { EmptyState } from "@/components/states";
import { JobRowItem } from "./job-row";
import { useRestorePlace } from "./place";
import type { JobRow } from "./model";
import { SaveNote } from "./save-note";
import { RegionLink } from "@/components/region-link";
import { useSavedJobs } from "./use-saved";
import { ThinHeading } from "./thin-heading";
import { FULL_SKILLS } from "@/lib/match/rank";
import { isScored } from "@/lib/match/score";

/** Saved ads, newest first. One you remove stays until you leave, so it can be put back. */
export function SavedList({ initial, mine }: { initial: JobRow[]; mine: ReadonlySet<string> }) {
  const current = useSavedJobs(initial).data;
  useRestorePlace(current);
  const [shown, setShown] = useState(current);
  const fresh = current.filter((j) => !shown.some((s) => s.id === j.id));
  if (fresh.length) setShown([...fresh, ...shown]);

  if (shown.length === 0) {
    return (
      <div data-empty>
        <EmptyState
          title="Nothing saved yet"
          action={
            <RegionLink href="/jobs" className={buttonClass()}>
              See live ads
            </RegionLink>
          }
        >
          Use Save on any ad and it is kept here.
        </EmptyState>
        <div className="split">
          <div className="short-side">
            <SaveNote />
          </div>
        </div>
      </div>
    );
  }
  // As in the best order: ads that name only two or three skills stand under their own head,
  // after the others, where the list holds both kinds.
  const isThin = (job: JobRow) => isScored(job.skills.length) && job.skills.length < FULL_SKILLS;
  const thin = shown.filter(isThin);
  const full = shown.filter((job) => job.skills.length >= FULL_SKILLS);
  const grouped = mine.size > 0 && thin.length > 0 && full.length > 0;
  const rows = grouped ? [...shown.filter((job) => !isThin(job)), ...thin] : shown;
  return (
    <section aria-label="Saved ads">
      <ol className="border-t border-ink" data-testid="job-list">
        {rows.map((job) => (
          <JobRowItem
            key={job.id}
            job={job}
            mine={mine}
            saved={initial}
            above={
              grouped && job === thin[0] ? (
                <ThinHeading count={thin.length} source="your saved ads" />
              ) : undefined
            }
          />
        ))}
      </ol>
      <div className="split max-sm:bg-surface">
        <div className="short-side py-6 max-sm:pr-0">
          <SaveNote />
        </div>
      </div>
    </section>
  );
}
