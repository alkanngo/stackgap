/** Test support: a throwaway, migrated database per test file. */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { closeDb, getSql } from "@/db/client";
import { migrateDatabase } from "@/db/migrate";
import type { Requirement, Source, Workplace } from "@/contract";

export async function createTestDatabase() {
  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) throw new Error("DATABASE_URL is required for database tests");
  const name = `stackgap_apitest_${randomBytes(6).toString("hex")}`;
  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const admin = postgres(baseUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await migrateDatabase(url.href);
  await closeDb();
  process.env.DATABASE_URL = url.href;
  return {
    async drop() {
      await closeDb();
      process.env.DATABASE_URL = baseUrl;
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

export type TestAd = {
  id: string;
  source?: Source;
  title?: string;
  company?: string;
  country?: string | null;
  workplace?: Workplace;
  publishedAt?: string | null;
  closedAt?: string | null;
  /** slug -> requirement */
  skills?: Record<string, Requirement>;
};

export async function insertAd(ad: TestAd): Promise<string> {
  const sql = getSql();
  const source = ad.source ?? "platsbanken";
  const id = `${source}:${ad.id}`;
  await sql`
    insert into ads (id, source, external_id, board, title, company, country, workplace, url,
      published_at, closed_at, content_hash, extractor_version)
    values (${id}, ${source}, ${ad.id}, 'test-board', ${ad.title ?? `Title ${ad.id}`},
      ${ad.company ?? "Test company"}, ${ad.country ?? null}, ${ad.workplace ?? "unknown"},
      ${`https://example.test/${ad.id}`}, ${ad.publishedAt ?? null}::text::timestamptz,
      ${ad.closedAt ?? null}::text::timestamptz, 'x', 1)`;
  for (const [slug, requirement] of Object.entries(ad.skills ?? {})) {
    await sql`
      insert into ad_skills (ad_id, skill_slug, requirement, snippet)
      values (${id}, ${slug}, ${requirement}, ${`Evidence for ${slug}.`})`;
  }
  return id;
}
