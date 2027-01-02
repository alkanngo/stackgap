import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

// Kept on globalThis so Next hot reload reuses one pool instead of opening a new one per edit.
const store = globalThis as typeof globalThis & {
  stackgapDb?: { sql: postgres.Sql; db: Database; transactions?: postgres.Sql };
};

/** Set DB_PREPARE=false behind a transaction mode pooler, which cannot keep prepared statements. */
export function prepareStatements(): boolean {
  return process.env.DB_PREPARE !== "false";
}

function open(url: string) {
  const prepare = prepareStatements();
  const options = { max: 10, prepare, onnotice: () => {} };
  if (prepare) {
    const sql = postgres(url, options);
    return { sql, db: drizzle(sql, { schema }) };
  }
  // Supabase's pooler gives the server away at the first ReadyForQuery and mixes the answers of
  // pipelined queries, so none are sent. (`max_pipeline` is missing from the library's types.)
  const unpipelined: object = { max_pipeline: 0 };
  const sql = postgres(url, { ...options, ...unpipelined });
  // At 0, postgres.js cannot start a transaction. They get a pool that is sent nothing but BEGIN,
  // behind which it queues nothing; inside a transaction the server stays with this client.
  const transactions = postgres(url, { ...options, max: 3 });
  drizzle(transactions); // the same type parsers as on the main pool
  sql.begin = transactions.begin;
  return { sql, db: drizzle(sql, { schema }), transactions };
}

// Nothing connects (or reads DATABASE_URL) until the first call, so importing is safe at build time.
function connection() {
  if (!store.stackgapDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    store.stackgapDb = open(url);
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
  await Promise.all([current?.sql, current?.transactions].map((sql) => sql?.end({ timeout: 5 })));
}
