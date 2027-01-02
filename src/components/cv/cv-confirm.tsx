"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FoundSkill } from "@/lib/cv";
import { plural } from "@/lib/plural";
import { excerpt } from "./excerpt";

/**
 * Before anything counts: every skill found, with the words of the CV that name it, to keep or to
 * remove, and any that were missed to add.
 */
export function CvConfirm({
  found,
  pagesRead,
  pages,
  nameOf,
  options,
  present,
  onUse,
  onCancel,
}: {
  found: readonly FoundSkill[];
  /** Set when only the first pages were read. */
  pagesRead?: number;
  pages?: number;
  nameOf: (slug: string) => string;
  options: readonly SkillOption[];
  /** The visitor's own skills, which these would replace. */
  present: readonly string[];
  onUse: (skills: string[]) => void;
  onCancel: () => void;
}) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<string[]>([]);
  const listed = new Set([...added, ...found.map((skill) => skill.slug)]);
  const kept = [...found.map((skill) => skill.slug), ...added].filter((s) => !removed.has(s));

  // the very skills one has replace nothing
  const replaces =
    kept.length === present.length && kept.every((slug) => present.includes(slug))
      ? 0
      : present.length;

  const toggle = (slug: string) =>
    setRemoved((was) => {
      const now = new Set(was);
      if (!now.delete(slug)) now.add(slug);
      return now;
    });

  const row = (slug: string, quote: React.ReactNode) => {
    const out = removed.has(slug);
    return (
      <li key={slug} className="cv-found" data-removed={out || undefined}>
        <span className="cv-name">
          {out ? <s>{nameOf(slug)}</s> : nameOf(slug)}
          {out && <span className="sr-only"> (removed)</span>}
        </span>
        <Button
          variant={out ? "outline" : "quiet"}
          aria-label={`${out ? "Put back" : "Remove"} ${nameOf(slug)}`}
          onClick={() => toggle(slug)}
        >
          {out ? "Put back" : "Remove"}
        </Button>
        {quote}
      </li>
    );
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      title="We found these skills"
      className="cv-dialog"
      footer={
        <>
          <Button
            variant="solid"
            aria-disabled={kept.length === 0}
            aria-describedby="cv-kept"
            onClick={() => kept.length > 0 && onUse(kept)}
            className="aria-disabled:opacity-40"
          >
            See my matches
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
          <p id="cv-kept" role="status" className="cv-kept">
            {kept.length === 0 ? (
              "Keep at least one skill to see your matches."
            ) : (
              <span data-number-source="cv">
                {kept.length} {plural(kept.length, "skill", "skills")} kept
              </span>
            )}
          </p>
        </>
      }
    >
      <p className="text-sm">
        <span data-number-source="cv">{found.length}</span>{" "}
        {plural(found.length, "skill", "skills")} found in your CV. A word in a CV is not proof of
        skill, so keep only what you can really use.
      </p>
      {pagesRead !== undefined && pages !== undefined && (
        <p className="pt-1 text-sm font-semibold">
          Only the first <span data-number-source="cv">{pagesRead}</span> of{" "}
          <span data-number-source="cv">{pages}</span> pages were read.
        </p>
      )}
      {replaces > 0 && (
        <p className="pt-1 text-sm font-semibold">
          These replace your <span data-number-source="stack">{replaces}</span>{" "}
          {plural(replaces, "skill", "skills")}. Undo brings them back.
        </p>
      )}
      <div className="py-3">
        <SkillCombobox
          label="Add a skill"
          options={options}
          owned={listed}
          onAdd={(slug) => setAdded((was) => [slug, ...was])}
        />
      </div>
      <ul aria-label="Skills found" className="cv-list">
        {added.map((slug) => row(slug, <p className="cv-quote">Added by you</p>))}
        {found.map((skill) => {
          const [before, word, after] = excerpt(skill.line, skill.at);
          return row(
            skill.slug,
            <p className="cv-quote" data-number-source="cv">
              “{before}
              <mark>{word}</mark>
              {after}”
            </p>,
          );
        })}
      </ul>
    </Dialog>
  );
}
