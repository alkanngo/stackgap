import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { TAXONOMY } from "../lib/skills/taxonomy";
import { skills } from "./schema";

const migrationsFolder = fileURLToPath(new URL("./migrations", import.meta.url));

/** Applies pending migrations, then upserts the skill taxonomy (ad_skills references it). */
export async function migrateDatabase(url: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    await db
      .insert(skills)
      .values([...TAXONOMY])
      .onConflictDoUpdate({
        target: skills.slug,
        set: { name: sql`excluded.name`, category: sql`excluded.category` },
      });
  } finally {
    await client.end();
  }
}
