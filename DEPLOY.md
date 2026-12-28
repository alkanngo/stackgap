# Deploying Stackgap

Nothing is deployed. These are the steps for the owner, who also chooses the host and plan.

## What is needed

- A host for a Next.js app on Node 22.22 or newer: any Node server or container host, or Vercel.
- Managed PostgreSQL 16 with the `pg_trgm` extension available. Use a direct or session mode
  connection string: the app uses prepared statements, which some transaction mode poolers reject.
- Outbound HTTPS from wherever the ingest runs to `jobsearch.api.jobtechdev.se`,
  `boards-api.greenhouse.io` and `api.ashbyhq.com`.

Several providers have free tiers for both. Check their current terms: limits change.

## Environment variables

| Name | Where | Value |
| --- | --- | --- |
| `DATABASE_URL` | app, ingest | connection string; add `?sslmode=require` if the provider asks |
| `IP_HASH_SALT` | app | long random secret, for example `openssl rand -hex 32` |
| `NEXT_PUBLIC_SITE_URL` | app, at build time and run time | public origin, `https://...` |
| `TRUST_PROXY` | app | `1` behind a proxy that sets `x-forwarded-for` (Vercel and most hosts) |

Set `TRUST_PROXY` only if a proxy sets or appends to `x-forwarded-for`: the last entry is taken
as the client address. Without it every visitor shares one rate limit, including the 10 new
reports an hour.

## Steps

1. Create the database.
2. First data load, from a checkout on your machine (not from the app host):

       npm ci
       DATABASE_URL='postgres://...' npm run db:rebuild

   It migrates, loads the committed history, ingests the live ads and runs `verify:data`. It exits
   non-zero on any failure and can be run again.
3. Deploy the app with the variables above.
   - Node host: `npm ci && npm run build`, then `npm start` (`PORT` selects the port). Put HTTPS in
     front of it.
   - Vercel: import the repository, set the variables, keep the default Next.js settings. Choose a
     function region near the database.
4. Daily ingest: in the repository, add the Actions secret `DATABASE_URL` (Settings, Secrets and
   variables, Actions). Start the `Ingest` workflow once by hand. Without the secret the workflow
   succeeds and does nothing. Scheduled workflows run from the default branch only, and GitHub
   disables them after a period without repository activity; re-enable it in the Actions tab.

## Checks after a deploy

    curl -s https://YOUR-SITE/api/health          # {"ok":true,"db":"up"}
    DATABASE_URL='postgres://...' npm run verify:data
    BASE_URL=https://YOUR-SITE DATABASE_URL='postgres://...' npm run verify:numbers
    BASE_URL=https://YOUR-SITE npm run verify:lighthouse

The last two store one report each in the database. Also open `/`, `/jobs`, `/trends` and
`/methods`, and check that the data date is today after the first scheduled ingest.

## Rollback

- App: redeploy the previous commit, or use the host's rollback. Saved jobs and reports stay.
- Schema: migrations only go forward. Take a backup before a release that adds one
  (`pg_dump -Fc "$DATABASE_URL" -f before.dump`), and restore with
  `pg_restore --clean --if-exists -d "$DATABASE_URL" before.dump`.
- Data: live ads, history and skills can be rebuilt with `db:rebuild`. Saved jobs and reports
  cannot: they exist only in the database, so keep backups on.

## Costs to watch

- Database storage and compute hours. `select pg_size_pretty(pg_database_size(current_database()))`
  gives the size. Some free tiers suspend an idle database, which slows the first request.
- Outbound traffic: `/api/field` is the largest response. It has an ETag and cache headers, so keep
  the host's CDN on.
- Function invocations and running time, if serverless.
- GitHub Actions minutes, if the repository is private (daily ingest and CI).
- `reports` and `saved_ads` grow with use and are not pruned.

## Adding a new history quarter

When Arbetsförmedlingen publishes a new file under
`https://data.arbetsformedlingen.se/annonser/historiska/`:

1. Add its name (for example `2026-Q4`) to `SOURCE_FILES` in `src/history/download.ts`, and extend
   the covered range where the history code and tests state it.
2. Run `npm run history download`, then the aggregation step. The download skips files that are
   already cached and unchanged.
3. Check the new months in `data/trends/` (a low total means a partial month), commit and push.
4. The next `Ingest` workflow run loads them into the deployed database.
