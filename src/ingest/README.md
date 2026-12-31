# src/ingest

Owner: ingest executor. Source adapters (Platsbanken, Greenhouse, Ashby, Lever), places,
scrubbing, the run loop and the live set.

- `boards.ts`: the company boards read on every run.
- `roles.ts`: which board roles are technical. Strict on purpose.
- `places.ts`, `geo.ts`: location strings to places. An ambiguous name gives no place.
- `live-set.ts`: open ads of the latest window, one row per job (SPEC 11.3).
- `live-check.ts`: what `npm run verify:data` checks about the live set.
