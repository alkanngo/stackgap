/**
 * npm run verify:data [-- --rerun] [--offline]
 * Prints what is stored and exits 1 on a violation. `--rerun` ingests again and prints the delta;
 * `--offline` skips asking Platsbanken for its current total.
 */
import { parseArgs } from "node:util";
import { closeDb, getDb, getSql } from "../src/db/client";
import { BOARDS } from "../src/ingest/boards";
import { createFetchJson } from "../src/ingest/http";
import { searchUrl } from "../src/ingest/platsbanken";
import { closeUnlisted, jobsFor, runIngest } from "../src/ingest/run";
import {
  duplicates,
  failedBoards,
  liveBySource,
  misplaced,
  scanForContacts,
} from "../src/ingest/verify";

const { values } = parseArgs({
  options: { rerun: { type: "boolean" }, offline: { type: "boolean" } },
});
/** Stored live Platsbanken ads may differ from the API total by at most this. */
const TOLERANCE = 0.02;

const sql = getSql();
const http = createFetchJson();
const violations: string[] = [];

if (values.rerun) {
  const jobs = jobsFor(http, BOARDS);
  const runs = await runIngest(getDb(), jobs);
  if (runs.every((r) => r.status !== "failed")) {
    runs.push(...(await closeUnlisted(getDb(), jobs)));
  }
  const sum = (key: "inserted" | "updated" | "closed") => runs.reduce((n, r) => n + r[key], 0);
  console.log(
    `rerun delta: inserted=${sum("inserted")} updated=${sum("updated")} closed=${sum("closed")} ` +
      `(${runs.length} boards, ${runs.filter((r) => r.status !== "ok").length} not ok)`,
  );
  for (const r of runs.filter((r) => r.inserted || r.updated || r.closed)) {
    console.log(`  ${r.source}/${r.board}: +${r.inserted} ~${r.updated} closed=${r.closed}`);
  }
}

const sources = await liveBySource(sql);
for (const s of sources) {
  console.log(`live ${s.source}: ${s.live} (boards ${s.boards}, closed ${s.closed})`);
}
console.log(`live total: ${sources.reduce((n, s) => n + s.live, 0)}`);
if (sources.length === 0) violations.push("no ads stored");

const stored = sources.find((s) => s.source === "platsbanken")?.live ?? 0;
let apiTotal: number;
if (values.offline) {
  const [run] = await sql<{ total: number | null }[]>`
    select api_total as total from ingest_runs
    where source = 'platsbanken' and status <> 'failed' order by started_at desc, id desc limit 1`;
  apiTotal = run?.total ?? 0;
} else {
  const body = (await http(searchUrl({}, 0, 0))) as { total: { value: number } };
  apiTotal = body.total.value;
}
const share = apiTotal ? stored / apiTotal : 0;
console.log(
  `platsbanken: api total ${apiTotal} (${values.offline ? "last run" : "now"}), stored live ${stored} = ${(share * 100).toFixed(2)} %`,
);
if (Math.abs(1 - share) > TOLERANCE) violations.push("platsbanken count outside 2 % of API total");

const dup = await duplicates(sql);
console.log(`duplicates: (source, external_id)=${dup.external} id=${dup.id}`);
if (dup.external || dup.id) violations.push("duplicate ads");

const wrong = await misplaced(sql);
console.log(`city-country pairs: ${wrong.reduce((n, w) => n + w.ads, 0)} violations`);
for (const w of wrong) console.log(`  ${w.city}, ${w.country}: ${w.ads}`);
if (wrong.length) violations.push("city and country disagree");

const [skills] = await sql<{ rows: number; ads: number; unscored: number }[]>`
  select
    (select count(*)::int from ad_skills) as rows,
    (select count(*)::int from ads where closed_at is null) as ads,
    (select count(*)::int from ads a where closed_at is null
      and (select count(*) from ad_skills s where s.ad_id = a.id) < 2) as unscored`;
console.log(
  `ad_skills: ${skills!.rows} rows; live ads with fewer than 2 skills: ${skills!.unscored}`,
);

const scan = await scanForContacts(sql);
const found = Object.entries(scan.violations);
console.log(
  `contact scan: ${scan.columns} text columns, ${scan.values} values, ` +
    `${found.reduce((n, [, count]) => n + count, 0)} violations`,
);
for (const [column, count] of found) console.log(`  ${column}: ${count}`);
if (found.length) violations.push("contact details stored");

const failed = await failedBoards(sql);
for (const f of failed) console.log(`latest run failed: ${f.source}/${f.board}`);
if (failed.length) violations.push("failed source boards");

await closeDb();
console.log(violations.length ? `FAIL: ${violations.join("; ")}` : "OK");
process.exit(violations.length ? 1 : 0);
