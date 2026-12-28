/** The pages the verify scripts visit, on an already running production build. */
import { randomInt } from "node:crypto";
import type { Browser, Page } from "@playwright/test";

export const BASE_URL = (
  process.env.BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`
).replace(/\/$/, "");

const STATIC_PATHS = ["/", "/jobs", "/trends", "/data", "/methods"] as const;

export interface PagePath {
  /** Route as written in the spec, for the report. */
  name: string;
  path: string;
}

async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}/api/graphql`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      // Read only by a server started with TRUST_PROXY: keeps reruns out of one shared limit.
      "x-forwarded-for": `198.51.100.${randomInt(1, 255)}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as { data?: T; errors?: { message: string }[] };
  if (!response.ok || body.errors || !body.data) {
    const reason = body.errors?.map((e) => e.message).join("; ") ?? "no data";
    throw new Error(`GraphQL ${response.status}: ${reason}`);
  }
  return body.data;
}

/**
 * Opens a page and waits until it is ready: loaded, its heading shown and no loading state left.
 * Not "networkidle", which link prefetches can keep from ever happening.
 */
export async function openPage(page: Page, path: string) {
  const response = await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
  await page.locator("h1").first().waitFor({ state: "attached" });
  // LoadingState (src/components/states.tsx) draws hidden placeholder rows; aria-busy also counts.
  await page.waitForFunction(
    () => !document.querySelector('[role="status"] [aria-hidden="true"], [aria-busy="true"]'),
  );
  return response;
}

/** Freezes a real report for the three most asked for skills. */
async function createReportPath(): Promise<string> {
  const { skills } = await graphql<{ skills: { slug: string; ads: number }[] }>(
    "{ skills { slug ads } }",
  );
  const top = [...skills]
    .sort((a, b) => b.ads - a.ads || a.slug.localeCompare(b.slug))
    .slice(0, 3)
    .map((s) => s.slug);
  const { createReport } = await graphql<{ createReport: { id: string } }>(
    "mutation ($skills: [String!]!) { createReport(skills: $skills) { id } }",
    { skills: top },
  );
  return `/r/${createReport.id}`;
}

/** The first job detail link on /jobs, so the check follows whatever URL the app uses. */
async function findJobPath(browser: Browser): Promise<string> {
  const page = await browser.newPage();
  try {
    await openPage(page, "/jobs");
    const detail = /^\/jobs(\/[^/?#]+|\?(.*&)?(job|id)=)/;
    // The list is filled after load.
    await page.locator('a[href^="/jobs/"], a[href*="job="], a[href*="id="]').first().waitFor();
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
    const found = hrefs.find((href) => detail.test(href));
    if (!found) throw new Error("no job detail link found on /jobs (set JOB_PATH to override)");
    return found;
  } finally {
    await page.close();
  }
}

export async function pagePaths(browser: Browser): Promise<PagePath[]> {
  const up = await fetch(`${BASE_URL}/`).catch(() => null);
  if (!up?.ok) {
    throw new Error(`no running app at ${BASE_URL} (npm run build && npm start, or set BASE_URL)`);
  }
  return [
    ...STATIC_PATHS.map((path) => ({ name: path, path })),
    { name: "/jobs detail", path: process.env.JOB_PATH ?? (await findJobPath(browser)) },
    { name: "/r/[id]", path: process.env.REPORT_PATH ?? (await createReportPath()) },
  ];
}
