/** The recorded ads that the browser tests run on: their shape, the file, and loading them. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { REQUIREMENTS, type AdLocation } from "../src/contract";
import * as schema from "../src/db/schema";
import { migrateDatabase } from "../src/db/migrate";
import { loadHistory } from "../src/history/load";
import { refreshLiveSet } from "../src/ingest/live-set";
import { hasContact } from "../src/ingest/verify";
import { areaOfCountry } from "../src/lib/regions";
import { ensureDatabase, splitDatabaseUrl } from "./db-rebuild-core";

export const SNAPSHOT_FILE = fileURLToPath(new URL("../e2e/snapshot/ads.json.gz", import.meta.url));
export const DEFAULT_E2E_URL = "postgres://stackgap:stackgap@localhost:5432/stackgap_e2e";

/** One skill of an ad: slug, index into REQUIREMENTS, evidence. */
export type SnapshotSkill = [string, number, string];

/** One live ad, in the order of the file's `columns`. */
export type SnapshotAd = [
  id: string,
  source: string,
  board: string,
  title: string,
  company: string,
  city: string | null,
  region: string | null,
  country: string | null,
  workplace: string,
  language: string | null,
  url: string,
  publishedAt: string | null,
  firstSeenAt: string,
  lastSeenAt: string,
  textHash: string | null,
  skills: SnapshotSkill[],
  /** Absent in a snapshot recorded before ads had places of their own. */
  locations?: AdLocation[],
];

export interface Snapshot {
  /** When the recorded ingest finished: "today" for everything the tests read. */
  recordedAt: string;
  ads: SnapshotAd[];
}

/** A test ad that is made up: it exists in the snapshot only. */
export const isEdge = (id: string) => id.split(":")[1]!.startsWith("edge-");

export function readSnapshot(file = SNAPSHOT_FILE): Snapshot {
  return JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Snapshot;
}

const PHONE_LIKE = /(?<![\p{L}\p{N}])\+?\d(?:[ ()-]{0,2}\d){7,}/u;
const YEARS = /(?:19|20)\d\d\s?[-–]\s?(?:19|20)\d\d/g;
const ASKED_FOR = /(?<![\p{L}])(?:[Kk]ontakta|[Cc]ontact)\s+\p{Lu}\p{Ll}+/u;

/** Blunter than the ingest: anything that could be a way to reach a person. */
export function holdsContact(value: string): boolean {
  return (
    hasContact(value) ||
    value.includes("@") ||
    PHONE_LIKE.test(value.replace(YEARS, " ")) ||
    ASKED_FOR.test(value)
  );
}

/** The database the browser tests own. One named otherwise has to be asked for by name. */
export function e2eDatabaseUrl(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  return env.E2E_DATABASE_URL || DEFAULT_E2E_URL;
}

export function assertMayOverwrite(
  url: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const { name } = splitDatabaseUrl(url);
  if (!name.endsWith("_e2e") && url !== env.E2E_DATABASE_URL) {
    throw new Error(`refusing to overwrite database "${name}": its name does not end in _e2e`);
  }
}

const placeOf = ([, , , , , city, region, country]: SnapshotAd): AdLocation => ({
  city,
  region,
  country,
  area: areaOfCountry(country),
});

/** Creates the database if missing, migrates it, and puts the history and the snapshot in it. */
export async function loadSnapshot(url: string): Promise<number> {
  assertMayOverwrite(url);
  await ensureDatabase(url);
  await migrateDatabase(url);
  await loadHistory(url);
  const { recordedAt, ads } = readSnapshot();
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      await tx`truncate ads, ad_skills, saved_ads, reports, ingest_runs restart identity cascade`;
      const rows = ads.map((a) => ({
        id: a[0],
        source: a[1],
        external_id: a[0].slice(a[0].indexOf(":") + 1),
        board: a[2],
        title: a[3],
        company: a[4],
        city: a[5],
        region: a[6],
        country: a[7],
        workplace: a[8],
        language: a[9],
        url: a[10],
        published_at: a[11],
        first_seen_at: a[12],
        last_seen_at: a[13],
        text_hash: a[14],
        locations: tx.json(a[16] ?? (a[7] ? [placeOf(a)] : [])),
        content_hash: "snapshot",
        extractor_version: 0,
      }));
      const skills = ads.flatMap((a) =>
        a[15].map(([skill_slug, requirement, snippet]) => ({
          ad_id: a[0],
          skill_slug,
          requirement: REQUIREMENTS[requirement]!,
          snippet,
        })),
      );
      for (let i = 0; i < rows.length; i += 1000) {
        await tx`insert into ads ${tx(rows.slice(i, i + 1000))}`;
      }
      for (let i = 0; i < skills.length; i += 2000) {
        await tx`insert into ad_skills ${tx(skills.slice(i, i + 2000))}`;
      }
      await tx`
        insert into ingest_runs (source, board, started_at, finished_at, status, api_total, fetched)
        select source, board, ${recordedAt}, ${recordedAt}, 'ok', count(*), count(*)
        from ads group by source, board`;
    });
    // After the ads and their runs are in: the window is measured back from the recorded run.
    await refreshLiveSet(drizzle(sql, { schema }), { now: new Date(recordedAt) });
  } finally {
    await sql.end();
  }
  return ads.length;
}
