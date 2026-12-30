# e2e

Owner: QA executor. Playwright flows, run in Chromium and WebKit.

## The data: a recorded snapshot

The tests never read live data: what is advertised changes daily, and CI must not. They run on
`e2e/snapshot/ads.json.gz` (0.86 MB): the live ads of 30 December 2026 with their skills and
evidence, in their own database, `E2E_DATABASE_URL` (default
`postgres://stackgap:stackgap@localhost:5432/stackgap_e2e`). Before the server starts,
`scripts/e2e-db.ts` creates it if missing, migrates it, and loads the committed trends and the
snapshot, replacing what was there. It refuses a database whose name does not end in `_e2e`, unless
`E2E_DATABASE_URL` names it.

Five ads in it are made up, to hold the layout to shapes that break it: their ids are
`platsbanken:edge-1` to `edge-5` and their companies start with "Test case". They exist in the
snapshot only, never in live data.

Renew it with `DATABASE_URL=... node --import tsx scripts/e2e-record.ts`. That drops every value that
could be a contact detail; a unit test scans the file again. Then set the ad count in
`scripts/e2e-snapshot.test.ts`.

The other checks of a running server (`verify:numbers`, `verify:layout`) run on the same database
in CI. Live data is checked by the daily Ingest workflow and `npm run verify:data`.
