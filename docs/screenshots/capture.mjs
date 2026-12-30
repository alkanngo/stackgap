// Screenshots for README.md, from a running production build with real ads:
//   npm run build && npm start, then: node docs/screenshots/capture.mjs
// BASE_URL points elsewhere if needed, OUT_DIR writes somewhere else than next to this script.
// The report page is made for this run (one row in the database). Exits 1 if a page fails.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.env.OUT_DIR ?? fileURLToPath(new URL(".", import.meta.url));
// SCALE is the device pixel ratio: at 2 the folder is about 8 MB, at 1.5 just under 6.
const deviceScaleFactor = Number(process.env.SCALE ?? 1.5);
const view = (width, height, colorScheme) => ({
  suffix: `${width}-${colorScheme}`,
  viewport: { width, height },
  colorScheme,
  // A phone has no pointer: the page words its hints for touch.
  isMobile: width < 500,
  hasTouch: width < 500,
});
const wideLight = view(1440, 900, "light");
const phoneDark = view(390, 844, "dark");
const all = [wideLight, view(1440, 900, "dark"), view(390, 844, "light"), phoneDark];
/** The other pages are shown once wide and once on a phone. */
const two = [wideLight, phoneDark];

/** A frozen report for the site's example skills (a frontend profile), through the public API. */
async function reportPath() {
  const response = await fetch(new URL("/api/graphql", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: "mutation ($skills: [String!]!) { createReport(skills: $skills) { id } }",
      variables: {
        skills: ["react", "typescript", "javascript", "nextjs", "html", "css", "git"],
      },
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

const pages = [
  { name: "field", path: "/", views: all },
  { name: "jobs", path: "/jobs", views: all },
  { name: "ad", path: await adPath(), views: two },
  { name: "trends", path: "/trends", views: all },
  { name: "report", path: await reportPath(), views: all },
  { name: "data", path: "/data", views: two },
  { name: "methods", path: "/methods", views: two },
];

const browser = await chromium.launch();
for (const current of all) {
  const { suffix, ...options } = current;
  // Reduced motion: the dots are where they end up, not on the way there.
  const context = await browser.newContext({
    ...options,
    deviceScaleFactor,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  for (const { name, path, views } of pages) {
    if (!views.includes(current)) continue;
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
