/** Test support: a throwaway, migrated database per test file. */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { closeDb, getSql } from "@/db/client";
import { migrateDatabase } from "@/db/migrate";
import type { AdLocation, Requirement, Source, Workplace } from "@/contract";
import { areaOfCountry } from "@/lib/regions";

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
  /** Every place; left out, the country alone, or none without one. */
  locations?: AdLocation[];
  language?: string | null;
  workplace?: Workplace;
  publishedAt?: string | null;
  closedAt?: string | null;
  /** slug -> requirement */
  skills?: Record<string, Requirement>;
  /** Whether it stands in `live_ads`; left out, every open ad does. */
  live?: boolean;
};

export async function insertAd(ad: TestAd): Promise<string> {
  const sql = getSql();
  const source = ad.source ?? "platsbanken";
  const id = `${source}:${ad.id}`;
  const url = `https://example.test/${ad.id}`;
  const workplace = ad.workplace ?? "unknown";
  const locations =
    ad.locations ??
    (ad.country
      ? [{ city: null, region: null, country: ad.country, area: areaOfCountry(ad.country) }]
      : []);
  const main = locations[0];
  await sql`
    insert into ads (id, source, external_id, board, title, company, city, region, country,
      locations, language, workplace, url, published_at, closed_at, content_hash,
      extractor_version)
    values (${id}, ${source}, ${ad.id}, 'test-board', ${ad.title ?? `Title ${ad.id}`},
      ${ad.company ?? "Test company"}, ${main?.city ?? null}, ${main?.region ?? null},
      ${main?.country ?? ad.country ?? null}, ${JSON.stringify(locations)}::text::jsonb,
      ${ad.language ?? null}, ${workplace}, ${url},
      ${ad.publishedAt ?? null}::text::timestamptz, ${ad.closedAt ?? null}::text::timestamptz,
      'x', 1)`;
  if (ad.live ?? !ad.closedAt) {
    const regions = new Set<string>();
    for (const { area, country } of locations) {
      if (area) regions.add(area);
      if (country === "SE") regions.add("sweden");
    }
    if (regions.size === 0) regions.add("unknown");
    if (workplace === "remote") regions.add("remote");
    await sql`
      insert into live_ads (ad_id, locations, regions, workplace, copies)
      values (${id}, ${JSON.stringify(locations.map((l) => ({ ...l, url })))}::text::jsonb,
        ${[...regions].sort()}::text[], ${workplace}, 1)`;
  }
  for (const [slug, requirement] of Object.entries(ad.skills ?? {})) {
    await sql`
      insert into ad_skills (ad_id, skill_slug, requirement, snippet)
      values (${id}, ${slug}, ${requirement}, ${`Evidence for ${slug}.`})`;
  }
  return id;
}
