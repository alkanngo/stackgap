# Progress

Start: 2026-12-28 13:13 UTC. Hard limit: 2026-12-30 13:13 UTC, 30 rounds, or 4 rounds without a new PASS.
Rounds used: 2.

## Facts about the environment
- Postgres 16 local: `service postgresql start`. WebKit was installed with `playwright@1.63.0 install --with-deps webkit`.
- After the container restarts: start Postgres, `npm ci`, `npm run db:rebuild`.
- Pushes: work branch `claude/epic-gauss-yx83xz`, fast-forwarded to `main` when green.

## Log (UTC, times from `date -u`)
- 12-28 13:13 Sources checked: Platsbanken total 3121, history files 2016..2026-Q3 present, 50+ boards answer. SPEC.md written.
- 12-28 13:26 Phase 0 done: d9fff53 on branch and main, CI green (vitest 11/11, e2e 6/6 in Chromium + WebKit).
- 12-28 13:28 Phase 1 started: executors ingest, history, api, simulator, design in /home/user/wt/<name>, branches wt/<name>. Briefs in evidence/briefs/.
- 12-28 13:40-14:00 Merged: simulator, API + parameterised metrics, ops tooling, design system, ingest. Real ingest on the main database: 3,749 live ads, Platsbanken 3128/3128, 0 duplicates, contact scan 0.
- 12-28 13:57 Field variants scored by 3 fresh reviewers (overall): A 5, 6, 5.5; B 5, 5, 5; C 7, 7.5, 7. Chosen: C (skills queue at the line). Mandatory fixes: evidence/briefs/field-final.md.
- 12-28 14:05 Phase 2 started: wt/design = p-field (/, /r), wt/p-jobs, wt/p-docs, wt/p-trends (after history), wt/ingest follow-up (more boards). wt/ops to be resumed after history (db:rebuild, eval sample, CI).
- 12-28 14:10 History merged: 475,793 IT ads, 129 months (53 ok, 76 partial, 0 gap). Source cuts sentences from texts in 76 months; verified by the orchestrator on the raw 2026-Q3 file against the live API (see SPEC 5). Cache kept in /home/user/wt/history/evidence/history-cache.
- 12-28 14:30 Phase 2 pages merged (jobs, trends, data, methods, Field, reports). Live ads 4,240 from 156 boards. Open: one failing jobs unit test after the merge, Metric component exists in 3 versions, reposts inflate trends (one agency, 530 copies in 2022-12), city/country mismatches, company-fact false positives. Executors: history (reposts), ingest (location, precision), ops (rebuild, eval sample, CI), design (Field presence), p-jobs worktree = integration.
- 12-28 15:30 Merged: extractor 4 (462 skills, unscored ads 36 % -> 23 %), location pairs, repost rule, recomposed Field, integration pass (one Metric, one page header). Evaluation round 1 (two AI labellers) gave P 99.1 / R 96.2 on extractor 2, but became a development set; round 2 will be the published one. Running: design (type, report), history (extractor 4), ops (sample 2 + verify runs).
- 12-28 16:10 Merged: report page and type pairing, history on extractor 5 (402,265 distinct of 475,793 ads), contact-name scrubbing. Round 2 of the evaluation (extractor 4): P 95.0, R 93.4, requirement class only 70.9 % right (lead-in sentences ignored) -> round 2 is a second development set, extractor 6 in work (ingest), sample 3 will be published (ops). p-jobs fixes the back-to-list flow (red in CI on 4550ff4). Three fresh design reviewers run against port 3150 (wt/p-docs).
- 12-28 16:15 Accuracy published on fresh sample 3 with extractor 6: P 95.4, R 95.2, class 86.5, agreement F1 95.5 (labeller A mixed up two ads, documented). Design review (3 fresh, live site): overall 7, 7, 7. Common faults: Best matches flickers, weak crossing, unclear row numbers, phone payoff hidden, thin 100 % matches rank first, trends led by caveats. Being fixed: design (/, /r), p-jobs, p-trends; history re-aggregates with extractor 6; ops removes slow tests.
- 12-28 16:40 ROUND 1 on 01dfe12: unit 855/855, e2e 134/134 (Chromium + WebKit, CI=1), verify:data ok (3 sources, Platsbanken 3136/3136, duplicates 0, contacts 0), verify:numbers 155 ok, axe 0, Lighthouse mobile perf 91-100, a11y 100. G4 FAIL: labels cut by the line on /jobs at 1440, last design scores 7/7/7. In work: p-jobs (labels), design (phone crossing, example stack, TBT).
- 12-28 16:55 Merged: figures beside the line on /jobs. Waiting for design (phone crossing, example stack, TBT), then build, 3 fresh design reviewers, round 2.
- 12-28 17:15 ROUND 2 on c5dfa57: unit 855/855, e2e 140/140 locally, data/numbers/axe ok, Lighthouse perf 96-100. FAIL: CI red (phone worst case one text line too low, fallback font suspected), chips clipped at 1440 with a 7th skill. Both with design.
- 12-28 17:45 Three more fresh reviewers (on c5dfa57): 7, 7, 7 (idea 8, clarity 6-7, interaction 6-8, phone 7, consistency 8). In work: design (chips, font margin, clarity pass on /), p-trends (lead reaches today), docs2 in wt/p-docs (line only where it means match). p-jobs done: d0d0aa7, to be merged.
- 12-28 17:40 Merged: design chips and first screen margin (222c12a, CI cause: a wide system font wrapped the phone header), p-jobs, p-trends (lead 1.1% to 10.5% today). CI run 52349063558 on 0cfa8a6. Still in work: design clarity pass, docs2, p-trends small fix (figures touch the rule in the readout). Then build, 3 fresh design reviewers, round 3.
- 12-28 Merged as 5d5b6c3: design clarity pass (opening sentence, "Start with mine", one action per row, message with Undo), docs2 (line only where it means match), readout without rule. CI green on 0cfa8a6; 22c8bb5 running. Reviewers 7-9 (fresh) look at 5d5b6c3 on port 3150. Then round 3.
- 12-28 Reviewers 7-9 on 5d5b6c3: 7, 6.5, 7. True faults: on / text overlaps at 640-1024 and dots over "score." at 1440 (computed text positions), phone too squeezed, /trends led by incomplete months. In work: design (layout root cause, phone layout), p-trends (then/now first), layout in wt/ops (scripts/verify-layout.ts, general overlap check), p-jobs (denser rows). Then merge, build, verify:layout, 3 new reviewers, round 3.
