# src/lib/match

Owner: simulator executor. The one scoring implementation used by client, API and reports.
Import from `@/lib/match`.

- `scoreAd(skills, mineSet)`, `isOver(have, total)`, `isScored(skillCount)`
- `createFieldIndex(payload)` once per field payload, then `scoreAll(index, mine)`
- `nextBestSkill`, `previewSkill`, `skillEffects` (pass the `scoreAll` result to avoid rescoring)
- `summarize`, `describeSummary`, `histogram`, `skillAdCounts`

A report stores an unscored ad as `have = 0, total = 0`; `FieldScores.have` and
`FieldIndex.totals` keep the raw weights, so zero them where `index.scored` is 0.
