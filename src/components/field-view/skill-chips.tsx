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
    <ul aria-label="Skills counted as yours" className="chips">
      {skills.map((slug, at) => (
        <li key={slug} data-chip>
          <Chip pressed onToggle={() => onRemove(slug, at)} label={`Remove ${nameOf(slug)}`}>
            {nameOf(slug)}
          </Chip>
        </li>
      ))}
      <li>{last}</li>
    </ul>
  );
}
