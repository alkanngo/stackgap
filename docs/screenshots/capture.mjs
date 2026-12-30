// Screenshots for README.md, from a running production build with real ads:
//   npm run build && npm start, then: node docs/screenshots/capture.mjs
// BASE_URL points elsewhere if needed, OUT_DIR writes somewhere else than next to this script.
// The report page is made for this run (one row in the database). Exits 1 if a page fails.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.env.OUT_DIR ?? fileURLToPath(new URL(".", import.meta.url));
const views = [
  { suffix: "1440", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { suffix: "390-dark", viewport: { width: 390, height: 844 }, colorScheme: "dark" },
];

/** A frozen report for three common skills, through the public API. */
async function reportPath() {
  const response = await fetch(new URL("/api/graphql", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: 'mutation { createReport(skills: ["python", "sql", "azure"]) { id } }',
    }),
  });
  const body = await response.json();
  if (!body.data) throw new Error(`no report: ${JSON.stringify(body.errors)}`);
  return `/r/${body.data.createReport.id}`;
}

/** The newest ad at the top of /jobs, through the public API. */
async function adPath() {
  const response = await fetch(new URL("/api/graphql", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ jobs(first: 1, sort: NEWEST) { edges { node { id } } } }" }),
  });
  const body = await response.json();
  const id = body.data?.jobs.edges[0]?.node.id;
  if (!id) throw new Error(`no ad: ${JSON.stringify(body.errors)}`);
  return `/jobs/${encodeURIComponent(id)}`;
}

const pages = {
  field: "/",
  jobs: "/jobs",
  ad: await adPath(),
  trends: "/trends",
  report: await reportPath(),
  data: "/data",
  methods: "/methods",
};

const browser = await chromium.launch();
for (const { suffix, ...options } of views) {
  // Reduced motion: the dots are where they end up, not on the way there.
  const context = await browser.newContext({ ...options, reducedMotion: "reduce" });
  const page = await context.newPage();
  for (const [name, path] of Object.entries(pages)) {
    const response = await page.goto(new URL(path, base).href, { waitUntil: "load" });
    if (!response?.ok()) {
      console.error(`${path}: HTTP ${response?.status()}`);
      process.exitCode = 1;
      continue;
    }
    await page.locator("h1").first().waitFor({ state: "attached" });
    // The same ready signal as scripts/verify-pages.ts: no loading state left.
    await page.waitForFunction(
      () => !document.querySelector('[role="status"] [aria-hidden="true"], [aria-busy="true"]'),
    );
    await page.evaluate(() => document.fonts.ready);
    // The field draws its dots once /api/field has arrived, and says when they stand.
    if (name === "field") await page.locator('[data-field][data-flight="landed"]').waitFor();
    await page.screenshot({ path: join(out, `${name}-${suffix}.png`) });
    console.log(`${name}-${suffix}.png`);
  }
  await context.close();
}
await browser.close();
