/** Chooses the live ad that the match rule is drawn with. */
import type postgres from "postgres";
import { HALF_WEIGHT, LINE_DENOMINATOR, LINE_NUMERATOR } from "@/contract";

/**
 * The id of a live ad written in English, so that a reader of this site can check its quotes, with
 * 4 to 7 skills. First the most kinds of requirement; then a match with `stack` that leaves a
 * skill over, so that the picture shows both sides of the rule; then a sum of two terms or more.
 * Ties are settled by id, so the page does not change between two reads of the same data. Null
 * when no such ad is live.
 */
export async function findExampleAd(
  sql: postgres.ISql,
  stack: readonly string[],
): Promise<string | null> {
  const weight = sql`case k.requirement
    when 'required' then ${HALF_WEIGHT.required}::int
    when 'unknown' then ${HALF_WEIGHT.unknown}::int
    else ${HALF_WEIGHT.preferred}::int end`;
  const mine = sql`k.skill_slug = any(${[...stack]}::text[])`;
  const [row] = await sql<{ id: string }[]>`
    select a.id
    from live_ads l
    join ads a on a.id = l.ad_id
    join ad_skills k on k.ad_id = a.id
    where a.language = 'en'
    group by a.id
    having count(*) between 4 and 7
    order by
      count(distinct k.requirement) desc,
      (${LINE_DENOMINATOR}::int * coalesce(sum(${weight}) filter (where ${mine}), 0)
        >= ${LINE_NUMERATOR}::int * sum(${weight})
        and count(*) filter (where ${mine}) < count(*)) desc,
      (count(*) filter (where ${mine}) >= 2) desc,
      a.id collate "C"
    limit 1`;
  return row?.id ?? null;
}
