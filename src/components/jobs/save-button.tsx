"use client";

import { buttonClass } from "@/components/button";
import type { JobRow } from "./model";
import { useToggleSave } from "./use-saved";

/** A toggle: the label and the mark both say the state. */
export function SaveButton({
  job,
  initial,
  iconOnPhone = false,
}: {
  job: JobRow;
  initial: JobRow[];
  /** A list row's button: no box, and a phone shows the mark alone (the name is still read). */
  iconOnPhone?: boolean;
}) {
  const { saved, pending, toggle, failure } = useToggleSave(job, initial);
  return (
    <div className={`needs-js flex flex-col ${iconOnPhone ? "items-end" : "items-start"}`}>
      <button
        type="button"
        aria-pressed={saved}
        // The name starts with the visible word, "Save" or "Saved".
        aria-label={`${saved ? "Saved" : "Save"}: ${job.title}, ${job.company}`}
        aria-busy={pending}
        onClick={toggle}
        // In a list the figures are what differ: the button there has no box.
        className={`gap-1.5 px-2.5! ${
          iconOnPhone
            ? `${buttonClass("quiet")} ${saved ? "text-ink! font-bold" : ""}`
            : `${buttonClass(saved ? "solid" : "outline")} sm:px-3.5!`
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 12 14" className="h-3.5 w-3">
          <path
            d="M1.5 1h9v12L6 9.8 1.5 13z"
            stroke="currentColor"
            strokeWidth="1.5"
            fill={saved ? "currentColor" : "none"}
          />
        </svg>
        <span className={iconOnPhone ? "max-sm:sr-only" : ""}>{saved ? "Saved" : "Save"}</span>
      </button>
      {failure && (
        <p role="alert" className="mt-1 max-w-64 bg-surface text-sm font-medium text-ink">
          {failure}
        </p>
      )}
    </div>
  );
}
