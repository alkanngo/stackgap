import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "./store";

export const selectSkills = (state: RootState) => state.simulator.skills;
export const selectPreview = (state: RootState) => state.simulator.preview;
export const selectIsExample = (state: RootState) => state.simulator.isExample;
export const selectHydrated = (state: RootState) => state.simulator.hydrated;
export const selectCanUndo = (state: RootState) => state.simulator.past.length > 0;
export const selectCanRedo = (state: RootState) => state.simulator.future.length > 0;

/** The stack as a set, the form `@/lib/match` takes. Same object until the stack changes. */
export const selectSkillSet = createSelector(
  [selectSkills],
  (skills): ReadonlySet<string> => new Set(skills),
);

export const selectHasSkill = (state: RootState, slug: string) => selectSkillSet(state).has(slug);

/** The stack as it would be with the previewed skill; the stack itself when there is none. */
export const selectSkillsWithPreview = createSelector(
  [selectSkills, selectPreview],
  (skills, preview): readonly string[] =>
    preview === null || skills.includes(preview) ? skills : [...skills, preview],
);
