import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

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
    command: "npm start",
    // e2e/fixtures.ts gives each test its own x-forwarded-for, so rate limits do not add up.
    env: { PORT: String(port), TRUST_PROXY: "1" },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
