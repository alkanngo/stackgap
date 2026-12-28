import type postgres from "postgres";

/**
 * A timestamptz as ISO 8601 text. The shared pool has Drizzle's parsers, so timestamps would
 * otherwise arrive in PostgreSQL's own text format.
 */
export function isoColumn(sql: postgres.ISql, column: string, fraction: "MS" | "US" = "MS") {
  return sql`to_char(${sql(column)} at time zone 'utc', ${`YYYY-MM-DD"T"HH24:MI:SS.${fraction}"Z"`})`;
}
