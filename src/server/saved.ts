import { getSql } from "@/db/client";
import { AppError } from "./errors";
import { findJob, jobColumns, type Job } from "./jobs";

/** Stops one cookie from filling the table. */
export const MAX_SAVED_PER_VISITOR = 500;

/** Newest first. */
export async function listSavedJobs(visitorId: string | null): Promise<Job[]> {
  if (!visitorId) return [];
  const sql = getSql();
  return sql<Job[]>`
    select ${jobColumns(sql)}
    from saved_ads s
    join ads a on a.id = s.ad_id
    left join live_ads l on l.ad_id = a.id
    where s.visitor_id = ${visitorId}
    order by s.created_at desc, a.id`;
}

export async function findSavedIds(
  visitorId: string | null,
  adIds: readonly string[],
): Promise<Set<string>> {
  if (!visitorId || adIds.length === 0) return new Set();
  const sql = getSql();
  const rows = await sql<{ id: string }[]>`
    select ad_id as id from saved_ads
    where visitor_id = ${visitorId} and ad_id = any(${[...adIds]}::text[])`;
  return new Set(rows.map((r) => r.id));
}

async function requireJob(id: string): Promise<Job> {
  const job = await findJob(id);
  if (!job) throw new AppError("NOT_FOUND", "No job with that id.");
  return job;
}

/** Saving twice is the same as saving once. */
export async function saveJob(visitorId: string, id: string): Promise<Job> {
  const job = await requireJob(id);
  const sql = getSql();
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from saved_ads where visitor_id = ${visitorId} and ad_id <> ${id}`;
  if ((row?.n ?? 0) >= MAX_SAVED_PER_VISITOR) {
    throw new AppError("BAD_USER_INPUT", `At most ${MAX_SAVED_PER_VISITOR} saved jobs.`);
  }
  await sql`
    insert into saved_ads (visitor_id, ad_id) values (${visitorId}, ${id})
    on conflict do nothing`;
  return job;
}

export async function unsaveJob(visitorId: string | null, id: string): Promise<Job> {
  const job = await requireJob(id);
  if (visitorId) {
    await getSql()`delete from saved_ads where visitor_id = ${visitorId} and ad_id = ${id}`;
  }
  return job;
}
