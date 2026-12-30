# Stackgap: specification

Public English web app. It reads live job ads, measures which technologies they ask for, and shows how your match changes if you learn one more.

## 1. Rules that never bend
- Real data only. No invented ads, counts or sample numbers in the product. Test-only sentences are allowed in unit tests.
- Never store or log contact details. Ad text is processed in memory and discarded: the database keeps metadata, extracted skills and one scrubbed evidence snippet per skill.
- Every number in the UI comes from a named query in `src/lib/metrics/registry.ts`, is rendered through `<Metric id>` (which sets `data-metric`), and is listed on /methods with its SQL.
- Tests are never skipped, weakened or retried into green (`retries: 0`). Goals are never lowered.
- No hosting, no paid services, no secrets in the repo. npm only.

## 2. Match
Weights: must-have 2, nice to have 1, not marked 1.5 (in data: required, preferred, unknown). `match = weight(my skills in ad) / weight(all skills in ad)`.
Fewer than 2 skills in an ad = no score (still a dot, in its own zone). Over the line = match >= 70 %.
Words on /jobs, the ad page and saved jobs, one vocabulary: "ads you match" ("You match", filter "Only ads I match") and the "70% line" ("below the 70% line"); not "over the line" or "short of the line". The word for distance, on the whole site, is "1 skill away" ("2 skills away"). One pair of words for how an ad marks a skill, on every page, report and table: "must-have", "nice to have", "not marked" for the rest; "Required" and "Preferred" do not appear (the GraphQL enum names stay). /jobs and saved jobs are plain columns with no vertical rule, from 768 px text, one column for the skills (percentage and count, the bar under them, the names under that; every bar one width and left edge, so the 70 % ticks stand above each other) and Save; on a phone the bar runs between percentage and count. Every scored row has one format: the percentage large ("100%" too), "4 of 4 skills" small, the bar, the names. In the best order the matches stand under "70% or more" with their count; then one strong divider, "70% line", stands between the last match and the first ad below, saying how many are on each side, once however many pages are read; other sorts have none. Every scored row has the same thin unlabelled bar at every width: a segment per skill by weight, held filled, missing hollow, a tick at 70 %. Filled is orange only from 70 %; below it dark ink, on the ad page too. In the head the matches are the large figure and the count below the line is small text. On the ad page the buttons beside a skill read "I have this" and "I don't have this". Only a nice to have carries a word, "(nice to have)", in the rows, and the "70% or more" head states the match rule and says "Nice-to-haves count less.", with a link to /methods (on a phone the two sentences stand on the "70% line" divider, so that the list starts high). The ad page, and the live ad on /methods, have one horizontal bar in every case: a segment per skill as wide as its weight, yours first and filled (accent when the ad is a match), missing ones outlined and one solid mark at 70 % with its label; no names in the segments. The score of an ad page stands in one place for every ad, the column beside the title (on a phone under the company), "No score" there too. The rule in words is "You match an ad when you cover 70% of it. Must-haves weigh most." (/, the "70% or more" head on /jobs, never above the list, the /methods lead, the report note). Quotes stay in the ad's language, marked with `lang`, and the list's head says which ("Quoted from the ad, in Swedish"). Under it the skills stand as a list in the same order, which is the legend: swatch, name, "nice to have" where it applies, weight, the quote from the ad, and on the ad page the button. The names are text: "You have ... Missing ...", side by side where both fit, else a line each, the leading words never cut. A match of zero is not shown as a big figure: the count "0 of 3 skills" says it. A list of names is never cut: it wraps, and what two lines cannot hold is counted ("+3 more"). With the example's skills nothing is said of "you": "42 ads match", "Matches" on the ad page, "Matched" before the names; "you match" and "You have" are for the visitor's own skills. Without any skills there are no percentages, bars, divider or match filters: the list is newest first, rows read "Asks for ...", and the head offers "Add your skills to see your match" and "Use the example". Neighbouring ads with one title, employer and skills are one row that opens each ("2 openings"); counts stay counts of ads. At 1280 px and wider the filters are one row; under 768 px the opened filters stand in two equal columns.
Use integer half-weights (4/3/2) and compare `10*have >= 7*total`; no float comparison.
Order of the best ads (/jobs sorted by best, "Best matches" on /, the ads named in a new report): ads at 70% or more first, by the weight of the skills I have, falling, then match, falling, then newest; below the line by match, falling, then that weight, then newest. So an ad that uses many of my skills stands before "2 of 2". "Closest ads" never holds an ad that names none of my skills. Ads without a score come last. No sentence about the order: the percentage is what the eye follows (the only heads are those of /jobs above). In the compact "Best matches" on / each row leads with the percentage, "5 of 5 skills" quiet under it, all rows one height. The order never changes a figure; a report made earlier keeps the ads it named.
Next best skill = the unowned skill that moves the most ads over the line. Ties: larger total match gain, then slug A-Z. If the best moves 0 ads, say so and show the largest gain, labelled as such.
One implementation in `src/lib/match/` is used by client, API and reports; the SQL used for sorting is tested to agree with it.

## 3. Stack and layout
Next.js App Router, TypeScript strict, Tailwind 4, PostgreSQL 16 + Drizzle, GraphQL Yoga + Pothos + DataLoader + codegen, TanStack Query (all server state, nothing else), Redux Toolkit (simulator only), Vitest, Playwright 1.63.0 (pinned: matches the browsers installed here).
```
src/contract/      shared types + zod: single source of truth, change only via orchestrator
src/db/            schema.ts, client.ts, migrations/
src/lib/skills/    taxonomy.ts        src/lib/extract/   text -> skills
src/lib/match/     scoring            src/lib/metrics/   number registry
src/ingest/        platsbanken.ts greenhouse.ts ashby.ts boards.ts run.ts scrub.ts
src/history/       download, filter, aggregate    data/trends/  committed monthly aggregates
src/graphql/       schema, loaders, limits        src/server/   queries used by GraphQL and pages
src/simulator/     Redux slice, undo/redo         src/field/    canvas renderer
src/components/    design system    src/app/   pages    e2e/  Playwright    scripts/  CLI entry points
```
Env: `DATABASE_URL` (required), `IP_HASH_SALT`, `NEXT_PUBLIC_SITE_URL`. See `.env.example`.

## 4. Database
- `skills(slug pk, name, category)`
- `ads(id pk 'source:external', source platsbanken|greenhouse|ashby, external_id, board, title, company, city, region, country, workplace onsite|hybrid|remote|unknown, language, url, published_at, first_seen_at, last_seen_at, closed_at, content_hash, extractor_version)`; live = `closed_at is null`
- `ad_skills(ad_id, skill_slug, requirement required|preferred|unknown, snippet, pk both)`
- `ingest_runs(id, source, board, started_at, finished_at, status, api_total, fetched, inserted, updated, closed, error)`
- `saved_ads(visitor_id uuid, ad_id, created_at, pk both)`
- `reports(id nanoid, created_at, payload jsonb)`; payload is versioned and never recomputed
- `trend_months(month, skill_slug, ads)` and `trend_totals(month, total_ads, status ok|gap|partial, reason)`
- `rate_buckets(key, window_start, count)`; key = salted hash of IP

## 5. Data sources
- **Platsbanken** `jobsearch.api.jobtechdev.se/search?occupation-field=apaJ_2ja_LuF`, limit 100, offset max 2000. Split by published-before/after until each window is under 2000. The filter also returns ads whose own field label is not Data/IT (about 5 %): keep them, so our count equals the API total, and disclose it. Skill fields are empty; extract from text.
- **Greenhouse** `boards-api.greenhouse.io/v1/boards/{x}/jobs?content=true` and **Ashby** `api.ashbyhq.com/posting-api/job-board/{x}`: 25+ boards. Keep tech roles that are remote and open to Europe, or located in Spain or Dubai. Ashby: use `workplaceType`, never `isRemote`.
- Close ads missing from a *complete* fetch of that source/board. A failed or suspiciously small fetch (< 50 % of previous) closes nothing. Rerun = 0 inserted when nothing changed upstream.
- **History** `data.arbetsformedlingen.se/annonser/historiska/`: 2016..2025 yearly, 2026-Q1..Q3. One zip at a time, stream, same field, dedupe by id, month = publication month, delete the zip after. Only `data/trends/` is committed. Same extractor as live ads.
  **Verified fault in the source (2026-12-28):** the archive drops whole sentences from descriptions in 2020-01..2022-07 and 2023-01..2026-09. Checked on raw files: for 128 ads found both live and in 2026-Q3, archive text is 20 % shorter and Linux mentions fall 24 -> 4, Docker 16 -> 7, React 16 -> 15. Those months are `partial` with a reason. The UI must show them as such, must not compute rises/falls across a break, and must explain it on /trends and /methods.
- `scrub.ts` removes emails, phone numbers and named-contact sentences before anything reaches the database.

## 6. GraphQL (`/api/graphql`, public)
Queries: `stats`, `skills`, `jobs(filter{q,sources,workplace,skills,country,minMatch,over}, sort MATCH|NEWEST, mySkills, first<=50, after)` (cursor connection), `job(id)`, `savedJobs`, `trends(skills, from, to)`, `report(id)`.
Mutations: `saveJob(id)`, `unsaveJob(id)`, `createReport(skills)`; the server computes the report.
Limits: depth 8, cost limit, 60 requests/min per IP for outside callers with 429 + `Retry-After`; introspection works. Snippets load through DataLoader (no N+1: tested by counting queries).
Visitor cookie `sg_visitor`: random uuid, httpOnly, SameSite=Lax, `Secure` when the request is https; created on first save only.
`GET /api/field`: compact columnar payload of every live ad for the Field, ETag + CDN cache. `GET /trends.csv`.

## 7. Pages
- **/** The Field. One dot = one live ad. A matched ad is 2 x 2 cells of the same grid while the matches fit so. Dots short of the line get smaller with distance (coming from design). One 70 % match line with a tinted match side. Ads short of it stand in groups "1 skill", "2 skills", "3 or more" away; ads without a score are outlined dots. Hollow rings on the match side show what the best next skill would add. Under 1024 px the field is turned 90 degrees: the line lies across, the groups under it. Skill picker with search, counts, next best skill with preview, undo/redo (buttons, Ctrl/Cmd+Z, Shift), hover/tap/arrow keys on dots with ad detail, reset, share as report. Text alternative: live summary + table with the same facts. Starts with a clearly labelled example stack: C, Python, Linux, Git, Agile, CI/CD, Embedded systems ("Enter my skills" or "Keep this example"); the choice persists locally.
- **/jobs** Filters in the URL, infinite list with a real button fallback, match against my skills, detail with evidence snippets by requirement, link to the original, save with optimistic update and rollback, saved view.
- **/trends** Share of Swedish IT ads per skill, 2016-01 to 2026-09, multi-skill compare, starting from the visitor's skills. Section "Over time" has two views, kept in the URL. "By period" (default): evenly spaced columns 2016, 2017, 2018, 2019, Aug-Dec 2022 and Today, one connected line per skill, its share of each period's ads; values beside the first and last mark, the others too for two lines or fewer (three on a wide chart), none over another or over a mark; the stretches across months with lost text are dashed and said under the axis ("ad text lost for the months between"); the same figures as a table for screen readers. "By month": every month on one linear time axis to today, with bands where ad text was lost (incomplete months optionally drawn as yearly minimums), the range and "Read a month"; the range controls stand under the chart, so that the chart does not move between the views. Each row of the rose/fell table has one toggle in one place ("Add to chart" / "In chart"; under 1024 px the box alone). Today's names stay inside the frame, long ones on a second line. Skills of the visitor's stack (or the example's) have the field's small orange dot before the name in the table alone, with a key "in my skills" / "in the example"; no other orange. Table alternative, CSV.
- **/r/[id]** Frozen report, the front page's picture composed like the front page. From 1024 px: the headline with its number, the skills under it, then the field (columns and the line) with a tinted panel past the line holding the count, the pile with rings for the next skill and the best matches (with none, the closest ads and what each is missing, frozen with the report; when single skills move few ads, also the pairs of skills the front page offers); "One more skill" as a row under the field; notes last. Under 1024 px: headline, skills, one more skill, count and pile, groups, matches. The tint ends with what it holds. Says plainly that it is frozen, with the data date. OG metadata.
- **/data** a runnable example with its reply first, then API docs and limits. **/methods** the match rule on one live ad first (chosen by query: written in English, 4 to 7 skills, as many requirement kinds as possible), then definitions, SQL per number, precision/recall (AI-labelled), known faults.
- Loading, empty, error and 404 states everywhere.

## 8. Design
One idea: **the line**. A single rule marks 70 % and runs through the product at one consistent place (on /, with the match side tinted; turned to lie across on narrow screens; not on /jobs, whose ordered list draws the line as a divider: §2); things are either short of it or past it. One accent colour, for matching (and, on job rows, for the segments of skills you have). Everything else is quiet: flat neutral surface, one sans family self-hosted, tabular figures, strict grid, real typographic hierarchy.
Never: retro or terminal looks, paper texture, grain, gradients as decoration, flicker, generic card grids, stat-tile rows, eyebrow labels, emoji.
Motion explains crossing the line, in three steps: gather (one fade), cross (only the ads that pass the line fly, as a straight wave over it), close. Interruptible; with reduced motion the dots move instantly and nothing else animates.
390 px and 1440 px are both first class. Touch targets 44 px. Contrast AA. Focus always visible. Colour is never the only signal.

## 9. Quality gates
Clean browser flows; 10+ Playwright flows in Chromium and WebKit, 0 skipped, 0 flaky; CI green on main; Platsbanken count within 2 % of API total; 0 duplicates on rerun; 0 emails/phones in any text column; axe 0 serious/critical; Lighthouse mobile perf >= 85, a11y >= 95 on every page; design >= 8/10 from 3 fresh reviewers; precision/recall on 60 blind-labelled ads.
Commands: `npm run check` (lint, types, unit), `npm run e2e`, `npm run db:rebuild`, `npm run verify:data`, `npm run verify:numbers`, `npm run verify:lighthouse`, `npm run verify:axe`, `npm run verify:layout`, `npm run format:check`.

## 10. Working method
Executors work in separate git worktrees under `/home/user/wt/`, each with its own database `stackgap_<name>` and port. Nobody edits another folder or `src/contract/`; ask the orchestrator. Logs go to `evidence/` (gitignored). Status lives in PROGRESS.md.
