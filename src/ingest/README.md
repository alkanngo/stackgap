# src/ingest

Owner: ingest executor. Source adapters (Platsbanken, Greenhouse, Ashby, Lever), places,
scrubbing, the run loop and the live set.

- `platsbanken.ts`: JobTech JobStream. A first load reads the snapshot and then the stream; later
  runs read the stream since the last successful one (`ingest_runs.mode`). `--full` forces a first
  load; one is also due after 30 days, after 80 days without a successful run and when the
  extractor version changes (SPEC 11.1). `json-array.ts` reads a body item by item: only the
  closing bracket proves it whole, since a download can end early without an error. The stream
  allows one request a minute.
  Two things differ from the search API that was used before:
  - `workplace_model` is empty in JobStream, so workplace is "unknown" unless the title or
    location says remote. Not read from the text. Before the change (1 January 2027) the open ads
    held 626 on site, 276 hybrid and 56 remote.
  - The repeated-sentence rule of `company-text.ts` is not applied, because a stream does not hold
    an employer's other ads. Measured on the 2,857 ads of the field, it changed 30 (4 employers).
- `exclusions.ts`: employers who asked to be left out (below).
- An ad that cannot be read but has an id is neither stored nor closed; the others close as
  usual and the run is `partial`. An ad without an id makes a board's fetch incomplete, and fails a
  Platsbanken run. More than 5 invalid ads that are also more than 5 % of the fetch fail the run.
- Company boards: a complete answer is trusted whatever its size, and a 404 closes the board's
  ads. Other errors close nothing.
- Every request sends `stackgap-ingest (+<repository URL>)` (`http.ts`, also used for Hacker News).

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

## An employer asks to be left out

The list is `data/exclusions.json`. An entry is one of:

```json
[
  { "source": "greenhouse", "board": "token", "date": "2027-01-15", "issue": 12 },
  { "company": "Example AB", "date": "2027-01-15", "issue": 13 },
  { "ad": "platsbanken:12345678", "date": "2027-01-15", "issue": 14 }
]
```

`ad` is an ad id (`source:externalId`, also written `source%3AexternalId`), the ad's address on
this site (`https://<host>/jobs/greenhouse%3A123`) or its link at the source. Tracking added to a
link does not matter. Company names are compared without case, spacing and legal form ("Example AB" is
"example, Inc."; "Meta" is not "Metabase"). Never write a person's name in this file, in the
commit or in the issue's title. A sole trader is left out by ad id or link.

Steps:

1. Open an issue for the request, without copying the sender's name or address into it.
2. Add the entry with today's date and the issue number. A file of another shape stops the ingest.
3. Commit and push. The next ingest does the rest; to act at once, run the Ingest workflow (or
   `npm run ingest`). In one transaction it deletes the matching ads, open and closed, with their
   skills, live set rows and saved jobs, and takes their names out of stored reports. An excluded
   board is not read again.
4. Check the ingest log: an entry that matches no stored or fetched ad is named in one line
   (`exclusion matches no stored or fetched ad`). Right after a new entry it means a mistyped
   request. Later it is expected for an ad that is gone at the source, or a deleted Platsbanken
   ad that has not changed since. Then search the site for the company, and run
   `npm run verify:data`.
5. `e2e/snapshot/ads.json.gz` is a copy of live ads kept in the repository for the tests, and may
   hold the company's ads. With a database that has been ingested after step 2, run
   `npx tsx --env-file-if-exists=.env scripts/e2e-record.ts` (it applies the list too), then
   `npm run e2e`, and commit the new file. To see whether the old one holds the company:
   `gunzip -c e2e/snapshot/ads.json.gz | grep -ci "company name"`.
6. Older commits still hold the old snapshot. Rewriting the repository's history is a separate
   decision of the owner.
7. Answer the sender and close the issue.

To take an entry back, remove it: the next ingest reads the board again. Platsbanken ads come
back at the next first load (`npm run ingest -- --full`).
