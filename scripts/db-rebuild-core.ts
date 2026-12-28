import postgres from "postgres";

/** The target database's name, and a URL to the server's maintenance database. */
export function splitDatabaseUrl(url: string) {
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.slice(1));
  if (!name) throw new Error("DATABASE_URL names no database");
  parsed.pathname = "/postgres";
  return { name, maintenanceUrl: parsed.toString() };
}

async function canConnect(url: string): Promise<boolean> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`select 1`;
    return true;
  } catch (error) {
    // 3D000: the database does not exist. Anything else is a real failure.
    if ((error as { code?: string }).code === "3D000") return false;
    throw error;
  } finally {
    await sql.end();
  }
}

/**
 * Returns true when it had to create the database. An existing one is only connected to, so
 * hosted services that give no access to the maintenance database work too.
 */
export async function ensureDatabase(url: string): Promise<boolean> {
  if (await canConnect(url)) return false;
  const { name, maintenanceUrl } = splitDatabaseUrl(url);
  const sql = postgres(maintenanceUrl, { max: 1, onnotice: () => {} });
  try {
    await sql`create database ${sql(name)}`;
    return true;
  } finally {
    await sql.end();
  }
}
