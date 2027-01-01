/**
 * npm run ingest [-- --source=platsbanken|greenhouse|ashby|lever] [--board=name] [--full]
 * --full reads Platsbanken as a first load, from the snapshot.
 * Exits 1 when any source board failed.
 */
import { parseArgs } from "node:util";
import type { IngestRunResult } from "../src/contract";
import { closeDb, getDb } from "../src/db/client";
import { BOARDS } from "../src/ingest/boards";
import { createFetchJson } from "../src/ingest/http";
import { refreshLiveSet } from "../src/ingest/live-set";
import { closeUnlisted, jobsFor, runIngest } from "../src/ingest/run";

const { values } = parseArgs({
  options: { source: { type: "string" }, board: { type: "string" }, full: { type: "boolean" } },
});

const started = Date.now();
const listed = jobsFor(createFetchJson(), BOARDS, { full: values.full });
const jobs = listed.filter(
  (job) =>
    (!values.source || job.source === values.source) &&
    (!values.board || job.board === values.board),
);
if (jobs.length === 0) {
  console.error("ingest: no source board matches");
  process.exit(1);
}

const log = (r: IngestRunResult) =>
  console.log(
    `${r.status.padEnd(7)} ${r.source.padEnd(11)} ${r.board.padEnd(14)} ` +
      `api=${r.apiTotal ?? "-"} fetched=${r.fetched} +${r.inserted} ~${r.updated} closed=${r.closed}` +
      (r.error ? ` (${r.error})` : ""),
  );
const runs = await runIngest(getDb(), jobs, { log });
// Only a full run without failures knows that a board is gone rather than left out.
if (!values.source && !values.board && runs.every((r) => r.status !== "failed")) {
  runs.push(...(await closeUnlisted(getDb(), listed, log)));
}
const set = await refreshLiveSet(getDb());
await closeDb();
if (set) {
  console.log(
    `live set: ${set.rows.length} ads published in the ${set.window.days} days up to ${set.window.until}`,
  );
}

const sum = (pick: (r: IngestRunResult) => number) => runs.reduce((n, r) => n + pick(r), 0);
const failed = runs.filter((r) => r.status === "failed").length;
console.log(
  `total: boards=${jobs.length} failed=${failed} partial=${runs.filter((r) => r.status === "partial").length} ` +
    `inserted=${sum((r) => r.inserted)} updated=${sum((r) => r.updated)} closed=${sum((r) => r.closed)}`,
);
console.log(`ingest: ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
