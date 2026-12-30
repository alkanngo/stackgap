"use client";

import { Button } from "@/components/button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import { simulatorActions, useAppDispatch } from "@/simulator";

const NOTHING: ReadonlySet<string> = new Set();

/** How many of the most asked skills stand ready to be added. */
const ASKED = 5;

/**
 * With no skills there is no match to show, and no verdict: one strip under the head says how to
 * get one, in the same store as the front page.
 */
export function AddPrompt({ skills }: { skills: readonly SkillOption[] }) {
  const dispatch = useAppDispatch();
  const asked = [...skills].sort((a, b) => b.ads - a.ads).slice(0, ASKED);
  return (
    <div
      data-add
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-y border-ink py-3"
    >
      <p className="font-bold">Add your skills to see your match</p>
      <div className="w-full sm:w-64">
        <SkillCombobox
          label="Add a skill"
          options={skills}
          owned={NOTHING}
          onAdd={(slug) => dispatch(simulatorActions.add(slug))}
        />
      </div>
      <ul aria-label="Most asked for" className="flex flex-wrap gap-2">
        {asked.map((skill) => (
          <li key={skill.slug}>
            <Button
              aria-label={`Add ${skill.name}`}
              data-number-source="skill name"
              onClick={() => dispatch(simulatorActions.add(skill.slug))}
            >
              <span aria-hidden="true">+</span>
              {skill.name}
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="quiet" onClick={() => dispatch(simulatorActions.reset())}>
        Use the example
      </Button>
    </div>
  );
}
