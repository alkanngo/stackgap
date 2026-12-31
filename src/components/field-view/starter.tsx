"use client";

import { Metric } from "@/components/metric";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { Region } from "@/contract/core";
import { plural } from "@/lib/plural";

/** With no skills yet: a large box to type one in, and the ones the ads ask for most. */
export function Starter({
  options,
  owned,
  asked,
  onAdd,
  at,
}: {
  options: readonly SkillOption[];
  owned: ReadonlySet<string>;
  /** The most asked for, most first. */
  asked: readonly SkillOption[];
  onAdd: (slug: string) => void;
  /** The region the counts are of, as a metric's parameters. */
  at?: { region?: Region };
}) {
  return (
    <section data-add aria-labelledby="starter-heading" className="starter">
      <h2 id="starter-heading" className="starter-title">
        Add the skills you know
      </h2>
      <SkillCombobox label="Add a skill" options={options} owned={owned} onAdd={onAdd} />
      <ul aria-label="Most asked for" className="starter-list">
        {asked.map((skill) => (
          <li key={skill.slug}>
            <button type="button" className="starter-skill" onClick={() => onAdd(skill.slug)}>
              <span className="max-w-full font-bold wrap-anywhere">
                <span className="sr-only">Add </span>
                {skill.name}
              </span>
              <span className="text-xs text-ink-2">
                <Metric id="skill.ads" params={{ skill: skill.slug, ...at }} value={skill.ads} />{" "}
                {plural(skill.ads, "ad", "ads")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
