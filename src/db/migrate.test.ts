import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { migrateDatabase } from "./migrate";

// Runs against a throwaway database so it never touches development data.
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");

const name = `stackgap_migtest_${randomBytes(6).toString("hex")}`;
const url = new URL(baseUrl);
url.pathname = `/${name}`;

const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });
let sql: postgres.Sql;

beforeAll(async () => {
  await admin.unsafe(`create database ${name}`);
  await migrateDatabase(url.href);
  sql = postgres(url.href, { max: 1, onnotice: () => {} });
});

afterAll(async () => {
  await sql?.end();
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.end();
});

describe("migrations", () => {
  test("create every table", async () => {
    const rows = await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = 'public'`;
    expect(rows.map((r) => r.table_name).sort()).toEqual([
      "ad_skills",
      "ads",
      "hn_quarters",
      "hn_totals",
      "ingest_runs",
      "live_ads",
      "live_window",
      "rate_buckets",
      "reports",
      "saved_ads",
      "skills",
      "trend_months",
      "trend_totals",
    ]);
  });

  test("are idempotent and keep the taxonomy in sync", async () => {
    await migrateDatabase(url.href);
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from skills`;
    expect(row?.n).toBe(TAXONOMY.length);
  });

  test("enforce the ad id format", async () => {
    const insert = (id: string) => sql`
      insert into ads (id, source, external_id, board, title, company, url, content_hash, extractor_version)
      values (${id}, 'ashby', '1', 'test-board', 'Test title', 'Test company', 'https://example.test/1', 'x', 1)`;
    await expect(insert("wrong")).rejects.toThrow(/ads_id_matches/);
    await expect(insert("ashby:1")).resolves.toBeDefined();
  });
});
