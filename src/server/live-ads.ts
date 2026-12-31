import type postgres from "postgres";
import type { LiveRegion, LiveWindow, Region, Requirement, Source, Workplace } from "@/contract";
import { isoColumn } from "./sql";

export type LiveAd = {
  id: string;
  title: string;
  company: string;
  source: Source;
  workplace: Workplace;
  /** ISO 639-1; null when unknown. */
  language: string | null;
  /** As in `live_ads.regions`. */
  regions: LiveRegion[];
  skills: { slug: string; requirement: Requirement }[];
  /** Place among the live ads, newest first: the last tie-break of the best ads. */
  newest: number;
};

/**
 * The condition that the row of `live_ads` under the alias `l` stands in the region; true for
 * Worldwide or none.
 */
export function inRegionSql(sql: postgres.ISql, region: Region | null | undefined) {
  return region && region !== "worldwide" ? sql`${region}::text = any(l.regions)` : sql`true`;
}

/** Every live ad (`live_ads`) with its skills, in one query and a stable order (by id). */
export async function loadLiveAds(sql: postgres.ISql, region?: Region | null): Promise<LiveAd[]> {
  const rows = await sql<
    (Omit<LiveAd, "skills"> & { slugs: string[]; requirements: Requirement[] })[]
  >`
    select a.id, a.title, a.company, a.source, l.workplace, a.language, l.regions,
      (row_number() over (order by a.published_at desc nulls last, a.id collate "C"))::int
        as newest,
      coalesce(array_agg(k.skill_slug order by k.skill_slug)
        filter (where k.skill_slug is not null), '{}') as slugs,
      coalesce(array_agg(k.requirement::text order by k.skill_slug)
        filter (where k.skill_slug is not null), '{}') as requirements
    from live_ads l
    join ads a on a.id = l.ad_id
    left join ad_skills k on k.ad_id = a.id
    where ${inRegionSql(sql, region)}
    group by a.id, l.ad_id
    order by a.id collate "C"`;
  return rows.map(({ slugs, requirements, ...ad }) => ({
    ...ad,
    skills: slugs.map((slug, i) => ({ slug, requirement: requirements[i] ?? "unknown" })),
  }));
}

/** How the live set was made (`live_window`); null before the first ingest. */
export async function getLiveWindow(sql: postgres.ISql): Promise<LiveWindow | null> {
  const [row] = await sql<LiveWindow[]>`
    select days, ${isoColumn(sql, "since")} as since, ${isoColumn(sql, "until")} as until
    from live_window
    where id = 1`;
  return row ?? null;
}
