# src/ingest

Owner: ingest executor. Source adapters (Platsbanken, Greenhouse, Ashby, Lever), places,
scrubbing, the run loop and the live set.

- `boards.ts`: the company boards read on every run.
- `roles.ts`: which board roles are technical. Strict on purpose: a level word in a technical
  department is not enough, the title must also name a technical subject. People, partner, market,
  procurement, laboratory and healthcare-network jobs are out even with a technical word.
- `company-text.ts`: what is taken out before the extractor reads an ad. A sentence that stands
  (case, digits and punctuation aside) in 5 or more different titles of one company, or in 3 or more
  and 80 % of them, is the company's own text; it is kept when it asks for or names the tools of the
  job; closing invitations and prose that only names fields in the company's voice are not. So
  are sentences that name a person with a role, and the employer's name as the subject of its own
  sentence is no mention of its product.
  "PDM" counts as PDM systems only among product-data words. One fetch of a board is enough; no text is stored.
- `sole-trader.ts`: an employer written "Surname, Firstname" is a person. It is stored as
  "Sole trader (name not kept)", and the live set never merges two ads of that label.
- `language.ts`: the script, or else the language of the bulk of the sentences; when mixed, the
  title's.
- `places.ts`, `geo.ts`: location strings to places. An ambiguous name gives no place.
  A title or location that says "remote" in plain words makes the ad remote; body text never does.
- `live-set.ts`: open ads of the latest window, one row per job (SPEC 11.3).
- `live-check.ts`: what `npm run verify:data` checks about the live set.
