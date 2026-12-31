import { createHash } from "node:crypto";
import type postgres from "postgres";
import { getSql } from "@/db/client";
import {
  FIELD_PAYLOAD_VERSION,
  HALF_WEIGHT,
  SOURCES,
  WORKPLACES,
  type FieldPayload,
} from "@/contract";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { getDataDate } from "./data-date";
import { loadLiveAds, type LiveAd } from "./live-ads";

const EPOCH = new Date(0).toISOString();

/** The columnar form of `ads`, in the order given. */
export function toFieldPayload(ads: readonly LiveAd[], generatedAt: string): FieldPayload {
  // Only the skills some ad asks for, in slug order.
  const used = new Set(ads.flatMap((ad) => ad.skills.map((s) => s.slug)));
  const skills = TAXONOMY.filter((s) => used.has(s.slug)).sort((a, b) =>
    a.slug < b.slug ? -1 : 1,
  );
  const index = new Map(skills.map((s, i) => [s.slug, i]));

  const payload: FieldPayload = {
    v: FIELD_PAYLOAD_VERSION,
    generatedAt,
    skills,
    ids: [],
    titles: [],
    companies: [],
    sources: [],
    workplaces: [],
    // Filled from `live_ads` and `live_window` by the server's version of this function.
    regions: [],
    languageCodes: [],
    languages: [],
    window: { days: 45, since: generatedAt || EPOCH, until: generatedAt || EPOCH },
    offsets: [0],
    skillIndexes: [],
    halfWeights: [],
  };
  for (const ad of ads) {
    payload.ids.push(ad.id);
    payload.titles.push(ad.title);
    payload.companies.push(ad.company);
    payload.sources.push(SOURCES.indexOf(ad.source));
    payload.workplaces.push(WORKPLACES.indexOf(ad.workplace));
    payload.regions.push(0);
    payload.languages.push(-1);
    for (const { slug, requirement } of ad.skills) {
      const i = index.get(slug);
      if (i === undefined) continue;
      payload.skillIndexes.push(i);
      payload.halfWeights.push(HALF_WEIGHT[requirement]);
    }
    payload.offsets.push(payload.skillIndexes.length);
  }
  return payload;
}

export async function getFieldPayload(sql: postgres.ISql = getSql()): Promise<FieldPayload> {
  // Newest first: the client's order of the best ads breaks its ties by the order given.
  const ads = (await loadLiveAds(sql)).sort((a, b) => a.newest - b.newest);
  // The data date, not the clock, so that unchanged data keeps its ETag.
  return toFieldPayload(ads, (await getDataDate(sql)) ?? new Date(0).toISOString());
}

export function etagFor(body: string): string {
  return `"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`;
}

/** Weak comparison, as If-None-Match requires (a compressing proxy may add `W/`). */
export function matchesEtag(ifNoneMatch: string | null, etag: string): boolean {
  return (ifNoneMatch ?? "")
    .split(",")
    .map((t) => t.trim().replace(/^W\//, ""))
    .some((t) => t === etag || t === "*");
}
