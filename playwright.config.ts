import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
// The tests' own database, filled from e2e/snapshot (see e2e/README.md). Never DATABASE_URL.
const database =
  process.env.E2E_DATABASE_URL || "postgres://stackgap:stackgap@localhost:5432/stackgap_e2e";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  workers: 2,
  forbidOnly: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "off" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  // Runs the production build: `npm run build` first.
  webServer: {
    // The setup is part of this command: Playwright starts the server before any globalSetup.
    command: "node --import tsx scripts/e2e-db.ts && npm start",
    // e2e/fixtures.ts gives each test its own x-forwarded-for, so rate limits do not add up.
    env: { PORT: String(port), TRUST_PROXY: "1", DATABASE_URL: database },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
