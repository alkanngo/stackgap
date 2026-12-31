/** `npm run db:rebuild`: from an empty Postgres to a complete database. Safe to run again. */
import { spawnSync } from "node:child_process";
import { migrateDatabase } from "../src/db/migrate";
import { loadHistory } from "../src/history/load";
import { ensureDatabase } from "./db-rebuild-core";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

/** Runs another entry point of this folder; its output is the progress of the step. */
function script(...args: string[]) {
  const result = spawnSync(process.execPath, ["--import", "tsx", ...args], { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${args.join(" ")} exited with ${result.status ?? result.signal}`);
  }
}

const steps: [string, () => void | Promise<void>][] = [
  [
    "create the database if it is missing",
    async () => console.log((await ensureDatabase(url)) ? "created" : "already there"),
  ],
  ["apply migrations and sync the skill taxonomy", () => migrateDatabase(url)],
  [
    "load the committed history",
    async () => {
      const { months, rows, quarters } = await loadHistory(url);
      console.log(
        `trends loaded: ${months} months, ${rows} skill rows; Hacker News: ${quarters} quarters`,
      );
    },
  ],
  ["ingest the live ads", () => script("scripts/ingest.ts")],
  ["verify the data", () => script("scripts/verify-data.ts")],
];

const started = Date.now();
for (const [index, [label, run]] of steps.entries()) {
  const stepStarted = Date.now();
  console.log(`\n[${index + 1}/${steps.length}] ${label}`);
  try {
    await run();
  } catch (error) {
    console.error(`db:rebuild failed at "${label}": ${(error as Error).message}`);
    process.exit(1);
  }
  console.log(`done in ${Math.round((Date.now() - stepStarted) / 1000)} s`);
}
console.log(`\ndb:rebuild: complete in ${Math.round((Date.now() - started) / 1000)} s`);
