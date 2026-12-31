# e2e

Owner: QA executor. Playwright flows, run in Chromium and WebKit.

## The data: a recorded snapshot

The tests never read live data: what is advertised changes daily, and CI must not. They run on
`e2e/snapshot/ads.json.gz` (2 MB), recorded on 31 December 2026: the open ads of every region
published in the 45 days before that ingest, the copies that are merged included, with their skills
and evidence. They go in their own database, `E2E_DATABASE_URL` (default
`postgres://stackgap:stackgap@localhost:5432/stackgap_e2e`). Before the server starts,
`scripts/e2e-db.ts` creates it if missing, migrates it, loads the committed history (Swedish months
and Hacker News quarters) and the snapshot, replacing what was there, and builds the live set with
`refreshLiveSet`. The window is measured back from the recorded ingest, so every load gives the same
set: 6,796 ads. It refuses a database whose name does not end in `_e2e`, unless `E2E_DATABASE_URL`
names it.

Seventeen ads in it are made up, to hold the pages to shapes that break them. Their companies start
with "Test case", they are older than every real ad, and they exist in the snapshot only:

| Ids | Shape |
|---|---|
| `platsbanken:edge-1` to `edge-5` | very long title and names, very many skills |
| `greenhouse:edge-6`, `edge-6-2` to `edge-6-9` | one opening in nine places; the live set holds `edge-6` |
| `greenhouse:edge-7` | no stated place |
| `greenhouse:edge-8` | a title in Japanese, tagged `ja` |
| `greenhouse:edge-9` | remote, in an area with no country |

Renew it with `DATABASE_URL=... node --import tsx scripts/e2e-record.ts`, after an ingest that has
finished. That drops every value that could be a contact detail; a unit test scans the file again.
Then set the counts in `scripts/e2e-snapshot.test.ts`.

The other checks of a running server (`verify:numbers`, `verify:layout`) run on the same database
in CI. Live data is checked by the daily Ingest workflow and `npm run verify:data`.
