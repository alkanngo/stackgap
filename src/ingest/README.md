# src/ingest

Owner: ingest executor. Source adapters (Platsbanken, Greenhouse, Ashby, Lever), places,
scrubbing, the run loop and the live set.

- `boards.ts`: the company boards read on every run.
- `roles.ts`: which board roles are technical. Strict on purpose: a level word in a technical
  department is not enough, the title must also name a technical subject.
- `company-text.ts`: what is taken out before the extractor reads an ad. A sentence that stands
  (case, digits and punctuation aside) in 5 or more different titles of one company, or in 3 or more
  and 80 % of them, is the company's own text; it is kept when it asks for or names the tools of the
  job. So are sentences that name a person with a role, and the employer's name as the subject of
  its own sentence is no mention of its product. One fetch of a board is enough; no text is stored.
- `places.ts`, `geo.ts`: location strings to places. An ambiguous name gives no place.
  A title or location that says "remote" in plain words makes the ad remote; body text never does.
- `live-set.ts`: open ads of the latest window, one row per job (SPEC 11.3).
- `live-check.ts`: what `npm run verify:data` checks about the live set.
