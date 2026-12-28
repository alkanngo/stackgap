# src/simulator

Owner: simulator executor. Redux slice for the skill simulator, with undo and redo.
Import from `@/simulator` in client components.

- Wrap the page in `<SimulatorProvider>`; call `useUndoRedoShortcuts()` once inside it.
- Read with `useAppSelector`: `selectSkills`, `selectSkillSet`, `selectHasSkill`, `selectPreview`,
  `selectSkillsWithPreview`, `selectIsExample`, `selectHydrated`, `selectCanUndo`, `selectCanRedo`.
- Write with `useAppDispatch` and `simulatorActions`: `toggle`, `add`, `remove`, `setAll`,
  `reset`, `undo`, `redo`, `preview`.
- Before `selectHydrated` is true the stack is the example, on the server too.
- `?skills=a,b` is imported once, saved, and removed from the address bar; undo restores the
  previous stack.
