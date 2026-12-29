"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/button";
import { EmptyState } from "@/components/states";
import { JobRowItem } from "./job-row";
import { useRestorePlace } from "./place";
import type { JobRow } from "./model";
import { SaveNote } from "./save-note";
import { useSavedJobs } from "./use-saved";

/** The page's rule for one block of a list that ends: the page draws none there. */
export const RULE =
  "relative isolate before:pointer-events-none before:absolute before:inset-y-0 before:left-[calc(70%-0.75px)] before:-z-10 before:w-[1.5px] before:bg-(--line)";

/** Saved ads, newest first. One you remove stays until you leave, so it can be put back. */
export function SavedList({ initial, mine }: { initial: JobRow[]; mine: ReadonlySet<string> }) {
  const current = useSavedJobs(initial).data;
  useRestorePlace(current);
  const [shown, setShown] = useState(current);
  const fresh = current.filter((j) => !shown.some((s) => s.id === j.id));
  if (fresh.length) setShown([...fresh, ...shown]);

  if (shown.length === 0) {
    // Nothing to hold against the line, so the page draws none (see OwnStackGuard).
    return (
      <div data-empty>
        <EmptyState
          title="Nothing saved yet"
          action={
            <Link href="/jobs" className={buttonClass()}>
              See live ads
            </Link>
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
  return (
    <section aria-label="Saved ads">
      <ol className={`border-t border-ink ${RULE}`} data-testid="job-list">
        {shown.map((job) => (
          <JobRowItem key={job.id} job={job} mine={mine} saved={initial} />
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
