# Deploying Stackgap on Vercel and Supabase

Nothing is deployed. These steps are for the owner. Statements about Vercel, Supabase and GitHub
were checked against their documentation on **30 December 2026** (sources at the end). Limits and
menu names change, so look again if something does not match.

## What was tested, and what was not

Tested on one machine, with PostgreSQL 16 and PgBouncer 1.22 (not Supabase's own pooler), over TLS:

- `db:rebuild` as a role without superuser or `CREATEDB` rights, into an existing database, through
  a session mode pool: 171 s, `pg_trgm` created by that role, `verify:data` passed.
- `npm start` behind a transaction mode pool without prepared statements, with `DB_PREPARE=false`:
  `/`, `/jobs`, one job, `/trends`, `/data`, `/methods`, `/trends.csv`, `/api/field` and
  `/api/health` answered 200; a job was saved and listed after a reload; a report was created and
  opened; 60 requests for `/trends` at once all answered 200.
- The same **without** `DB_PREPARE=false`: in two runs of two, the saved list did not load within
  30 s after the first save.
- Seen on the live site: Supabase's transaction pooler mixes the answers of pipelined queries, so
  with `DB_PREPARE=false` the app sends none (`src/db/client.test.ts`, against a stand-in).

Not tested: anything on Vercel, Supabase or GitHub Actions; PostgreSQL 17, which new Supabase
projects may run.

## 1. Supabase project

1. Create a project. **Region:** North EU (Stockholm), `eu-north-1`, or another near most of your
   visitors (the ads are from around the world). Vercel has a function region in Stockholm
   (`arn1`). A project's region cannot be changed.
2. Set a long database password of letters and digits only, so that it needs no URL encoding.
3. **Turn the Data API off:** open
   `https://supabase.com/dashboard/project/_/integrations/data_api/overview` and switch off
   "Enable Data API". The app talks to Postgres only, so there is no reason to offer the tables
   over HTTP as well.
4. `pg_trgm`: nothing to do. The first migration runs `CREATE EXTENSION IF NOT EXISTS pg_trgm`,
   which needs no superuser. If the migration fails on it, enable `pg_trgm` under Database,
   Extensions, and run it again.

## 2. Which connection string goes where

Copy the strings from "Connect" in the Supabase dashboard: the pooler's host name contains an index
that cannot be guessed from the region. `REF` is the project reference.

| String | Form | Network | Prepared statements |
| --- | --- | --- | --- |
| Direct | `postgresql://postgres:PASSWORD@db.REF.supabase.co:5432/postgres` | IPv6 only (IPv4 is a paid add-on) | yes |
| Session pooler | `postgresql://postgres.REF:PASSWORD@aws-N-eu-north-1.pooler.supabase.com:5432/postgres` | IPv4 | yes |
| Transaction pooler | `postgresql://postgres.REF:PASSWORD@aws-N-eu-north-1.pooler.supabase.com:6543/postgres` | IPv4 | **no** |

Add `?sslmode=require` to the end of whichever you use.

| Who connects | Use | Why |
| --- | --- | --- |
| The app on Vercel | **Transaction pooler**, with `DB_PREPARE=false` | Vercel connects over IPv4 only. Functions start and stop in numbers, and this mode shares few server connections among them. |
| GitHub Actions (first load, daily ingest) | **Session pooler** | GitHub's runners connect over IPv4 only. A session keeps prepared statements and one connection for migrations and the ingest. No `DB_PREPARE`. |
| Your own machine | **Session pooler**; the direct string only if your network has IPv6 | For `verify:data`, `verify:numbers` and `pg_dump`. |

**TLS:** `sslmode=require` encrypts the connection but does not check the server's certificate.
Checking it (`verify-full` with Supabase's root certificate) is not set up here.

**Connections:** the free compute allows 200 pooler clients and 60 direct connections. Each app
instance opens at most 10.

## 3. Vercel project

1. Import the repository. Framework preset Next.js, default build settings. The build needs no
   database.
2. Settings, Functions, Function Regions: `arn1` (Stockholm). The default is `iad1` (Washington),
   an ocean away from the database. The free plan allows one region.
3. Node version: nothing to set. `package.json` says `"node": "22.x"`, so Vercel builds and runs
   on Node 22, as CI and every test here do.
4. Settings, Environment Variables (below), then deploy. A changed variable takes effect only in a
   new deployment.

The free Hobby plan has monthly limits and pauses use beyond them. Read its terms for the use it
permits.

## 4. Every variable the code reads

### The app and the data scripts

| Variable | Where to set it | Example form | Secret |
| --- | --- | --- | --- |
| `DATABASE_URL` | Vercel Production: transaction pooler. GitHub Actions secret: session pooler. Your shell: session pooler. | see step 2 | **yes** |
| `DB_PREPARE` | Vercel Production (and Preview, if it has a database). Not in GitHub. | `false` | no |
| `IP_HASH_SALT` | Vercel Production and Preview. The output of `openssl rand -hex 32`. Unset, each running instance makes its own, and rate limits do not hold across them. | 64 hex digits | **yes** |
| `NEXT_PUBLIC_SITE_URL` | Vercel Production, present at build time. Leave unset in Preview: links then follow the request's host. | `https://your-site.example` | no |
| `TRUST_PROXY` | Vercel Production and Preview. Vercel overwrites `x-forwarded-for` with the visitor's address, so it can be trusted there. | `1` | no |

**Preview deployments** must not write into the live database. Either set no `DATABASE_URL` for
Preview (pages that read data then fail), or give it a second free project with its own load.

### Only for tools run by hand or in tests (nothing to set on Vercel or GitHub)

| Variable | Read by | Example form | Secret |
| --- | --- | --- | --- |
| `BASE_URL` | the `verify:*` page checks | `https://your-site.example` | no |
| `PORT` | `npm start`, and the page checks when `BASE_URL` is unset | `3000` | no |
| `E2E_DATABASE_URL` | browser tests: their own database, never the live one | `postgres://USER:PASSWORD@localhost:5432/stackgap_e2e` | yes, if it has a password |
| `JOB_PATH`, `REPORT_PATH` | page checks, to pick the pages | `/jobs/ID`, `/r/ID` | no |
| `LAYOUT_WIDTHS` | `verify:layout` | `320,390,1440` | no |
| `CHROME_PATH` | `verify:lighthouse` | `/usr/bin/chromium` | no |

## 5. First data load, through GitHub Actions

1. In the repository: Settings, Secrets and variables, Actions, New repository secret. Name
   `DATABASE_URL`, value the **session pooler** string with `?sslmode=require`.
2. The workflow file must be on the default branch, or GitHub shows no "Run workflow" button.
3. Actions, Ingest, Run workflow, tick **First data load**, Run.

It runs `npm run db:rebuild`: migrations and the skill list, the committed monthly history, today's
ads from Platsbanken, Greenhouse, Ashby and Lever, the live set, then `verify:data`. It does not try to create a
database: the project's `postgres` database answers, so that step prints `already there`. It can
be run again.

**Time:** the first load downloads Platsbanken's whole JobStream snapshot, about 480 MB, at times
below 1 MB/s: 16 minutes in all on the test machine on 1 January 2027 (not measured on Actions).
Later runs read only the changes and take about 3 minutes. The job is stopped at 60
minutes.

**Green looks like:** every step green, and in the log of `db:rebuild`:

    [1/5] create the database if it is missing
    already there
    ...
    total: boards=156 failed=0 partial=0 inserted=4169 updated=0 closed=0
    ...
    contact scan: 27 text columns, 220097 values, 0 violations
    OK
    ...
    db:rebuild: complete in 171 s

The figures above and under "Size" are from earlier runs, before the ads became worldwide and
before JobStream; expect other counts and a longer run.

The counts change from day to day. If a source did not answer (`failed` above 0), run it again.
If the secret is missing, this run fails and says so.

## 6. Daily ingest

The same workflow runs at 03:17 UTC: migrations, the history file, the live ads, `verify:data`.
For Platsbanken it reads only what changed since the last successful run; the whole snapshot is
read again every 30 days, and when `src/ingest/README.md` says a first load is due.
Run it once by hand with the box **unticked** and see it green.

Scheduled runs use the default branch only, can be late, and in a public repository are turned off
after 60 days without activity (re-enable in the Actions tab). Without the secret a scheduled run
succeeds and does nothing, so green alone does not show that it loaded. A free Supabase project is
paused after a week without activity; the daily run should count, but watch the first weeks.

## 7. Checks after a deploy

    curl -s https://YOUR-SITE/api/health          # {"ok":true,"db":"up"}

Open `/`, `/jobs`, one job, `/trends`, `/data` and `/methods`. Save a job and reload
`/jobs?view=saved`. Create a report from `/` and open its `/r/...` address in a private window.

From your machine, with the session pooler string in `DATABASE_URL`:

    npm ci
    npx playwright install chromium
    npm run verify:data
    BASE_URL=https://YOUR-SITE npm run verify:numbers
    BASE_URL=https://YOUR-SITE npm run verify:lighthouse

The last two each store one report. After the first scheduled run, check that the data date on the
site is that day. `https://REF.supabase.co/rest/v1/saved_ads` must not return data.

## Size and free limits

A fresh `db:rebuild` with 4 169 live ads, measured with `pg_database_size`: **34 MB**.

| Table | MB, with indexes |
| --- | --- |
| `ads` | 11.8 |
| `ad_skills` | 8.0 |
| `trend_months` | 5.8 |
| our other tables | under 0.4 |
| PostgreSQL's own catalogues | the rest, about 8 |

Supabase's free plan includes **500 MB** of database per project (on a 2 GB disk that does not
grow; writes stop at 95 % of it), 5 GB of egress, two active projects and no automatic backups. A
new Supabase database is not empty, so expect a higher figure than above. Closed ads, reports and
saved jobs accumulate and are not pruned; the growth per month was not measured. Look now and then:

    select pg_size_pretty(pg_database_size(current_database()));

## Rollback and backups

- App: in Vercel, roll back to the previous deployment. Saved jobs and reports stay.
- Schema: migrations only go forward. The free plan has no backups, so take one before a release
  that adds a migration: `pg_dump -Fc -n public -n drizzle "$DATABASE_URL" -f before.dump`, and
  restore with `pg_restore --clean --if-exists -d "$DATABASE_URL" before.dump`.
- Data: live ads, history and skills come back with `db:rebuild`. Saved jobs and reports exist only
  in the database.

## The sources' terms

Read on 1 January 2027; `/data` and the README give the quotes and links. Platsbanken's JobStream
names a licence (CC0). None is stated for the historical files' page, the company boards' ads or
Hacker News posts. Y Combinator's terms restrict automated collection; the Hacker News threads
are read through its official API, and only counts are kept.

An employer asks for removal through an issue in the repository. The steps for the owner are in
`src/ingest/README.md`. The repository's address, also sent as the ingest's User-Agent, is in
`src/lib/repository.ts`.

## Costs to watch

- Database size against 500 MB, and egress against 5 GB.
- Vercel's function time and transfer. `/api/field` is the largest response; it has an ETag and
  cache headers.
- GitHub Actions minutes, if the repository is private.

## Adding a new history quarter

When Arbetsförmedlingen publishes a new file under
`https://data.arbetsformedlingen.se/annonser/historiska/`:

1. Add its name (for example `2026-Q4`) to `SOURCE_FILES` in `src/history/download.ts`, and move
   `LAST_MONTH` in `src/history/months.ts` to its last month.
2. `npm run history -- download`. It keeps a cache under `evidence/history-cache/` and skips files
   that are cached and unchanged. On a new machine it fetches every file, several gigabytes, one
   at a time. It needs `curl`.
3. `npm run history -- aggregate` rewrites `data/trends/trends.json` from the whole cache.
4. Check the new months (`status` and `reason` in that file) and whether the sentence removal
   described at `REDACTED_PERIODS` in `src/history/months.ts` still applies; extend or end it.
5. `npm run history -- load` puts the file into the database in `DATABASE_URL`. Run `npm test`
   and `npm run verify:numbers`, then commit and push.
6. The next `Ingest` workflow run loads it into the deployed database.

## Sources, read 30 December 2026

- <https://supabase.com/docs/guides/database/connecting-to-postgres>
- <https://supabase.com/docs/guides/troubleshooting/supabase--your-network-ipv4-and-ipv6-compatibility-cHe3BP>
- <https://supabase.com/pricing>
- <https://supabase.com/docs/guides/platform/database-size>
- <https://supabase.com/docs/guides/platform/compute-and-disk>
- <https://supabase.com/docs/guides/platform/regions>
- <https://supabase.com/docs/guides/api/securing-your-api>
- <https://vercel.com/docs/functions/configuring-functions/region>
- <https://vercel.com/docs/regions>
- <https://vercel.com/docs/environment-variables>
- <https://vercel.com/docs/functions/runtimes/node-js/node-js-versions>
- <https://vercel.com/docs/headers/request-headers>
- <https://vercel.com/docs/plans/hobby>
- <https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule>
