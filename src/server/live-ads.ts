import type postgres from "postgres";
import type { Requirement, Source, Workplace } from "@/contract";

export type LiveAd = {
  id: string;
  title: string;
  company: string;
  source: Source;
  workplace: Workplace;
  skills: { slug: string; requirement: Requirement }[];
  /** Place among the live ads, newest first: the last tie-break of the best ads. */
  newest: number;
};

/** Every live ad with its skills, in one query and a stable order (by id). */
export async function loadLiveAds(sql: postgres.ISql): Promise<LiveAd[]> {
  const rows = await sql<
    (Omit<LiveAd, "skills"> & { slugs: string[]; requirements: Requirement[] })[]
  >`
    select a.id, a.title, a.company, a.source, a.workplace,
      (row_number() over (order by a.published_at desc nulls last, a.id collate "C"))::int
        as newest,
      coalesce(array_agg(k.skill_slug order by k.skill_slug)
        filter (where k.skill_slug is not null), '{}') as slugs,
      coalesce(array_agg(k.requirement::text order by k.skill_slug)
        filter (where k.skill_slug is not null), '{}') as requirements
    from ads a
    left join ad_skills k on k.ad_id = a.id
    where a.closed_at is null
    group by a.id
    order by a.id collate "C"`;
  return rows.map(({ slugs, requirements, ...ad }) => ({
    ...ad,
    skills: slugs.map((slug, i) => ({ slug, requirement: requirements[i] ?? "unknown" })),
  }));
}
