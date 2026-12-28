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

/** Saved ads, newest first. One you remove stays until you leave, so it can be put back. */
export function SavedList({
  initial,
  mine,
  mineList,
}: {
  initial: JobRow[];
  mine: ReadonlySet<string>;
  mineList: readonly string[];
}) {
  const current = useSavedJobs(initial).data;
  useRestorePlace(current);
  const [shown, setShown] = useState(current);
  const fresh = current.filter((j) => !shown.some((s) => s.id === j.id));
  if (fresh.length) setShown([...fresh, ...shown]);

  if (shown.length === 0) {
    return (
      <>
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
      </>
    );
  }
  return (
    <section aria-label="Saved ads">
      <ol className="border-t border-ink" data-testid="job-list">
        {shown.map((job) => (
          <JobRowItem key={job.id} job={job} mine={mine} mineList={mineList} saved={initial} />
        ))}
      </ol>
      <div className="split">
        <div className="short-side py-6">
          <SaveNote />
        </div>
      </div>
    </section>
  );
}
