# src/lib/match

Owner: simulator executor. The one scoring implementation used by client, API and reports.
Import from `@/lib/match`.

- `scoreAd(skills, mineSet)`, `isOver(have, total)`, `isScored(skillCount)`
- `createFieldIndex(payload)` once per field payload, then `scoreAll(index, mine)`
- `nextBestSkill`, `previewSkill`, `skillEffects` (pass the `scoreAll` result to avoid rescoring)
- `summarize`, `describeSummary`, `histogram`, `skillAdCounts`

A report stores an unscored ad as `have = 0, total = 0`; `FieldScores.have` and
`FieldIndex.totals` keep the raw weights, so zero them where `index.scored` is 0.

Advice (the next best skill, the lists, the pairs, the gain that breaks ties, and the rings) counts
only ads that name `FULL_SKILLS` (4) skills or more (SPEC 11.4, `countsForAdvice`). `previewSkill`
follows it, so its `crossing` is not every ad that would cross: for that, compare `scoreAll`.
