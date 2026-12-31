// Screenshots for README.md, from a running production build with real ads:
//   npm run build && npm start, then: node docs/screenshots/capture.mjs
// BASE_URL points elsewhere if needed, OUT_DIR writes somewhere else than next to this script.
// The report page is made for this run (one row in the database). Exits 1 if a page fails.
// Page names as arguments take only those: node docs/screenshots/capture.mjs ad report-sweden
//
// Every page is taken at 390 and 1440 pixels, light and dark, for Worldwide (field-1440-light.png).
// The field, jobs, ad, trends and report pages are also taken for Sweden
// (field-sweden-1440-light.png): its report is made for Sweden, its ad is the best match there and
// its trends are the Swedish history.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.env.OUT_DIR ?? fileURLToPath(new URL(".", import.meta.url));
// SCALE is the device pixel ratio. At 1.25 the folder is about 9 MB; more pixels take more.
const deviceScaleFactor = Number(process.env.SCALE ?? 1.25);
const view = (width, height, colorScheme) => ({
  suffix: `${width}-${colorScheme}`,
  viewport: { width, height },
  colorScheme,
  // A phone has no pointer: the page words its hints for touch.
  isMobile: width < 500,
  hasTouch: width < 500,
});
const views = [
  view(1440, 900, "light"),
  view(1440, 900, "dark"),
  view(390, 844, "light"),
  view(390, 844, "dark"),
];

/** The site's example skills: a frontend profile. */
const example = ["react", "typescript", "javascript", "nextjs", "html", "css", "git"];

async function graphql(query, variables) {
  const response = await fetch(new URL("/api/graphql", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json();
  if (!body.data) throw new Error(`no answer: ${JSON.stringify(body.errors)}`);
  return body.data;
}

/** A frozen report for the example skills, through the public API. */
async function reportPath(region) {
  const data = await graphql(
    "mutation ($skills: [String!]!, $region: Region) { createReport(skills: $skills, region: $region) { id } }",
    { skills: example, region },
  );
  return `/r/${data.createReport.id}`;
}

/** The example's best match, the first ad of /jobs as a first visit orders it. */
async function adPath(region) {
  const data = await graphql(
    "query ($skills: [String!], $filter: JobFilter) { jobs(first: 1, sort: MATCH, mySkills: $skills, filter: $filter) { edges { node { id } } } }",
    { skills: example, filter: { region } },
  );
  const id = data.jobs.edges[0]?.node.id;
  if (!id) throw new Error(`no ad in ${region}`);
  return `/jobs/${encodeURIComponent(id)}`;
}

const sweden = "?region=sweden";
const known = [
  { name: "field", path: () => "/" },
  { name: "jobs", path: () => "/jobs" },
  { name: "ad", path: () => adPath("WORLDWIDE") },
  { name: "trends", path: () => "/trends" },
  { name: "report", path: () => reportPath("WORLDWIDE") },
  { name: "data", path: () => "/data" },
  { name: "methods", path: () => "/methods" },
  { name: "field-sweden", path: () => `/${sweden}` },
  { name: "jobs-sweden", path: () => `/jobs${sweden}` },
  { name: "ad-sweden", path: async () => `${await adPath("SWEDEN")}${sweden}` },
  { name: "trends-sweden", path: () => "/trends?data=sweden&region=sweden" },
  { name: "report-sweden", path: async () => `${await reportPath("SWEDEN")}${sweden}` },
];

const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !known.some((page) => page.name === name));
if (unknown.length > 0) throw new Error(`no such page: ${unknown.join(", ")}`);
// Only what is taken is looked up, so that no report is made for nothing.
const pages = [];
for (const page of known) {
  if (asked.length === 0 || asked.includes(page.name)) {
    pages.push({ ...page, path: await page.path() });
  }
}

const browser = await chromium.launch();
for (const current of views) {
  const { suffix, ...options } = current;
  // Reduced motion: the dots are where they end up, not on the way there.
  const context = await browser.newContext({
    ...options,
    deviceScaleFactor,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  for (const { name, path } of pages) {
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
    if (name.startsWith("field"))
      await page.locator('[data-field][data-flight="landed"]').waitFor();
    await page.screenshot({ path: join(out, `${name}-${suffix}.png`) });
    console.log(`${name}-${suffix}.png`);
  }
  await context.close();
}
await browser.close();
