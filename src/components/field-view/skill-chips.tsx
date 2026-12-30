"use client";

import { Chip } from "@/components/chip";

/** The skills counted as the visitor's, each one a button that takes it away. */
export function SkillChips({
  skills,
  nameOf,
  onRemove,
  last,
}: {
  skills: readonly string[];
  nameOf: (slug: string) => string;
  onRemove: (slug: string, at: number) => void;
  /** What adds one more, after them. */
  last: React.ReactNode;
}) {
  return (
    // on a phone the chips are one row that scrolls, and what adds one stands beside it
    <div className="chips">
      <ul aria-label="Skills counted as yours" className="chip-list">
        {skills.map((slug, at) => (
          <li key={slug} data-chip>
            <Chip pressed onToggle={() => onRemove(slug, at)} label={`Remove ${nameOf(slug)}`}>
              {nameOf(slug)}
            </Chip>
          </li>
        ))}
      </ul>
      <div className="chip-add">{last}</div>
    </div>
  );
}
