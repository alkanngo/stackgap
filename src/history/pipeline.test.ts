import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { TrendsFile } from "../contract";
import { migrateDatabase } from "../db/migrate";
import { aggregate } from "./aggregate";
import { cachePath, eachCachedAd, statsPath } from "./cache";
import { filterZip } from "./download";
import { loadTrends } from "./load";
import type { CachedAd, RawAd } from "./record";
import { IT_FIELD } from "./taxonomy";

// Zip to cache to aggregate to database, on hand-written test records.
const dir = mkdtempSync(join(tmpdir(), "history-test-"));
const out = join(dir, "trends.json");

/** A one-entry zip with stored (uncompressed) content. */
function zip(name: string, content: string): Buffer {
  const data = Buffer.from(content);
  const file = Buffer.from(name);
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(data.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(file.length, 22);
  const local = Buffer.concat([Buffer.from("PK\x03\x04"), common, file, data]);
  const central = Buffer.concat([
    Buffer.from("PK\x01\x02\x14\x00"),
    common,
    Buffer.alloc(14),
    file,
  ]);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06");
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

const ad = (id: string, date: string, text: string, field = IT_FIELD): RawAd => ({
  id,
  headline: "Testutvecklare",
  publication_date: date,
  occupation_field: [{ concept_id: field }],
  employer: { name: "Test AB" },
  description: { text },
});

async function addFile(name: string, records: RawAd[]) {
  const path = join(dir, `${name}.zip`);
  writeFileSync(path, zip(`${name}.jsonl`, records.map((r) => JSON.stringify(r)).join("\n")));
  const stats = await filterZip(path, cachePath(dir, name), { name, size: 1, etag: name });
  writeFileSync(statsPath(dir, name), JSON.stringify(stats));
  return stats;
}

const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");
const database = `stackgap_histtest_${randomBytes(6).toString("hex")}`;
const url = new URL(baseUrl);
url.pathname = `/${database}`;
const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await admin.unsafe(`create database ${database}`);
  await migrateDatabase(url.href);
});

afterAll(async () => {
  await admin.unsafe(`drop database if exists ${database} with (force)`);
  await admin.end();
  rmSync(dir, { recursive: true, force: true });
});

describe("history pipeline", () => {
  test("filters a zip into the cache, once per id", async () => {
    const stats = await addFile("2016", [
      ad("1", "2016-01-05", "Vi söker någon som kan React och Docker."),
      ad("1", "2016-01-05", "Vi söker någon som kan React och Docker."),
      ad("2", "2016-02-01", "Vi söker någon som kan Docker."),
      ad("3", "2016-01-09", "Vi söker en kock.", "another-field"),
    ]);
    expect(stats).toMatchObject({
      lines: 4,
      itAds: 2,
      duplicates: 1,
      firstPublished: "2016-01-05",
      lastPublished: "2016-02-01",
    });
    expect(stats.months["2016-01"]).toMatchObject({ all: 3, it: 1 });
    const cached: CachedAd[] = [];
    await eachCachedAd(cachePath(dir, "2016"), (a) => cached.push(a));
    expect(cached.map((a) => Object.keys(a).sort())[0]).toEqual([
      "company",
      "id",
      "publicationMonth",
      "text",
      "title",
    ]);
  });

  test("counts each ad once across files, in its publication month", async () => {
    await addFile("2017", [
      ad("1", "2016-01-05", "Vi söker någon som kan React och Docker."),
      ad("4", "2016-01-20", "Vi söker någon som kan React. React varje dag."),
      ad("5", "2015-12-31", "Vi söker någon som kan React."),
      // A repost of ad 4 with a new reference number.
      ad("6", "2016-01-25", "Vi söker någon som kan React. React varje dag. 123"),
    ]);
    const data = await aggregate(() => {}, { dir, out, workers: 2 });
    expect(data.months).toHaveLength(129);
    expect(data.months[0]).toMatchObject({
      month: "2016-01",
      status: "partial",
      totalAds: 2,
      rawAds: 3,
      skills: { docker: 1, react: 2 },
    });
    expect(data.months[1]).toMatchObject({ month: "2016-02", totalAds: 1, skills: { docker: 1 } });
    expect(data.months[2]).toMatchObject({ month: "2016-03", status: "gap", totalAds: 0 });

    const first = readFileSync(out, "utf8");
    await aggregate(() => {}, { dir, out, workers: 1 });
    expect(readFileSync(out, "utf8")).toBe(first);
    // aggregate() runs twice, and each run starts worker threads that compile the
    // TypeScript extractor: about 1.5 s alone, several times that on a loaded machine.
  }, 30_000);

  test("loads the committed format idempotently and drops counts of gap months", async () => {
    const sql = postgres(url.href, { max: 1, onnotice: () => {} });
    const snapshot = async () => ({
      totals: await sql`select * from trend_totals order by month`,
      months: await sql`select * from trend_months order by month, skill_slug`,
    });
    try {
      expect(await loadTrends(url.href, out)).toEqual({ months: 129, rows: 3 });
      const first = await snapshot();
      await loadTrends(url.href, out);
      expect(await snapshot()).toEqual(first);
      const source = JSON.parse(readFileSync(out, "utf8")) as TrendsFile;
      expect(source.months[0]!.reason).toBeTruthy();
      expect(first.totals[0]).toEqual({
        month: "2016-01",
        total_ads: 2,
        raw_ads: 3,
        status: "partial",
        reason: source.months[0]!.reason,
      });

      const file = JSON.parse(readFileSync(out, "utf8")) as TrendsFile;
      file.months[0]!.status = "gap";
      const changed = join(dir, "changed.json");
      writeFileSync(changed, JSON.stringify(file));
      expect(await loadTrends(url.href, changed)).toEqual({ months: 129, rows: 1 });
      expect((await snapshot()).months).toEqual([
        { month: "2016-02", skill_slug: "docker", ads: 1 },
      ]);
    } finally {
      await sql.end();
    }
  });
});
