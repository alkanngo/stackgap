"use client";

import { Button } from "@/components/button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import { simulatorActions, useAppDispatch } from "@/simulator";

const NOTHING: ReadonlySet<string> = new Set();

/**
 * With no skills there is no match to show, and no verdict: the way to get one stands where the
 * figure would, in the same store as the front page.
 */
export function AddPrompt({ skills }: { skills: readonly SkillOption[] }) {
  const dispatch = useAppDispatch();
  return (
    <div data-add className="flex w-full max-w-sm flex-col items-start gap-2">
      <p className="font-bold">Add your skills to see your match</p>
      <div className="w-full">
        <SkillCombobox
          label="Add a skill"
          options={skills}
          owned={NOTHING}
          onAdd={(slug) => dispatch(simulatorActions.add(slug))}
        />
      </div>
      <Button onClick={() => dispatch(simulatorActions.reset())}>Use the example</Button>
    </div>
  );
}
