import type postgres from "postgres";

/** When the last successful (or partly successful) ingest finished; null before the first. */
export async function getDataDate(sql: postgres.ISql): Promise<string | null> {
  const [row] = await sql<{ at: string | null }[]>`
    select to_char(max(finished_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
    from ingest_runs
    where status in ('ok', 'partial')`;
  return row?.at ?? null;
}
