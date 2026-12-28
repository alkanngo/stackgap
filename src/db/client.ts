import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

// Kept on globalThis so Next hot reload reuses one pool instead of opening a new one per edit.
const store = globalThis as typeof globalThis & {
  stackgapDb?: { sql: postgres.Sql; db: Database };
};

// Nothing connects (or reads DATABASE_URL) until the first call, so importing is safe at build time.
function connection() {
  if (!store.stackgapDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const sql = postgres(url, { max: 10, onnotice: () => {} });
    store.stackgapDb = { sql, db: drizzle(sql, { schema }) };
  }
  return store.stackgapDb;
}

export function getDb(): Database {
  return connection().db;
}

export function getSql(): postgres.Sql {
  return connection().sql;
}

/** For scripts and tests; the web server keeps its pool open. */
export async function closeDb(): Promise<void> {
  const current = store.stackgapDb;
  store.stackgapDb = undefined;
  await current?.sql.end({ timeout: 5 });
}
