import type { UnknownAction } from "@reduxjs/toolkit";
import { Button } from "@/components/button";

/** A label, the icon's path, whether it can be done now, and what does it. */
type Action = readonly [label: string, icon: string, can: boolean, action: () => UnknownAction];

/** Undo, redo and reset, quiet at the field's lower edge, and whose the skills are. */
export function SkillTools({
  note,
  actions,
  onAction,
  back,
}: {
  note: string;
  actions: readonly Action[];
  onAction: (action: () => UnknownAction) => void;
  /** With no skills, on a phone: the one way back to the example, in place of the three. */
  back?: () => UnknownAction;
}) {
  return (
    <div className="tools" data-back={back ? "" : undefined}>
      <p className="tools-note">{note}</p>
      {/* always all three, in their places: nothing moves when one of them can be used */}
      <div className="skills-history">
        {actions.map(([label, icon, can, action]) => (
          <Button
            key={label}
            variant="quiet"
            title={label}
            aria-disabled={!can}
            // nothing to do there, so nothing to stop at; it keeps the focus it already has
            tabIndex={can ? undefined : -1}
            onClick={() => can && onAction(action)}
            className="aria-disabled:opacity-40"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={icon} />
            </svg>
            <span className="max-lg:sr-only">{label}</span>
          </Button>
        ))}
      </div>
      {back && (
        <Button variant="quiet" className="tools-back" onClick={() => onAction(back)}>
          Back to the example
        </Button>
      )}
    </div>
  );
}
