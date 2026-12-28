import { existsSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, test } from "vitest";
import { ensureDatabase, splitDatabaseUrl } from "./db-rebuild-core";

if (existsSync(".env")) process.loadEnvFile(".env");

describe("splitDatabaseUrl", () => {
  test("keeps credentials and options", () => {
    expect(splitDatabaseUrl("postgres://u:p@h:5433/app?sslmode=require")).toEqual({
      name: "app",
      maintenanceUrl: "postgres://u:p@h:5433/postgres?sslmode=require",
    });
    expect(() => splitDatabaseUrl("postgres://u:p@h:5432")).toThrow("no database");
  });
});

describe("ensureDatabase", () => {
  test("creates a missing database once", async () => {
    const url = new URL(process.env.DATABASE_URL!);
    const name = `stackgap_rebuild_test_${process.pid}`;
    url.pathname = `/${name}`;
    const admin = postgres(splitDatabaseUrl(url.toString()).maintenanceUrl, { max: 1 });
    try {
      expect(await ensureDatabase(url.toString())).toBe(true);
      expect(await ensureDatabase(url.toString())).toBe(false);
    } finally {
      await admin`drop database if exists ${admin(name)}`;
      await admin.end();
    }
  });
});
