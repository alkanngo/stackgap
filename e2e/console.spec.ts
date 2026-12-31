/**
 * No page complains in the console, in any region: above all no hydration error, which React
 * throws when the server's words differ from the browser's (country names once did).
 */
import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";

const REGIONS = ["", "region=sweden", "region=asia-pacific"];

const PATHS = [
  "/",
  "/jobs",
  "/jobs?sort=newest&skills=react,typescript",
  "/jobs?view=saved",
  "/jobs?country=HK",
  "/jobs/greenhouse%3Aedge-8",
  "/trends",
  "/trends?data=sweden",
  "/data",
  "/methods",
];

const at = (path: string, region: string) =>
  region ? `${path}${path.includes("?") ? "&" : "?"}${region}` : path;

function complaintsOf(page: Page) {
  const complaints: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") complaints.push(`${page.url()} ${message.text()}`);
  });
  page.on("pageerror", (error) => complaints.push(`${page.url()} ${error.message}`));
  return complaints;
}

/**
 * Resolves once the page is alive and has had no request under way for half a second. Leaving a
 * page cancels its requests, which WebKit words as errors of the page. "networkidle" is reached
 * once for a document, and on a busy machine before React has started the page's own requests.
 */
function quietOf(page: Page) {
  const pending = new Set<Request>();
  let last = Date.now();
  page.on("request", (request) => {
    pending.add(request);
    last = Date.now();
  });
  const done = (request: Request) => {
    pending.delete(request);
    last = Date.now();
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return async () => {
    // hydrated: React has taken over every control, and then starts what the page asks for
    await page.waitForFunction(() =>
      [...document.querySelectorAll("body :is(a, button, input, select)")].every((element) =>
        Object.keys(element).some((key) => key.startsWith("__reactFiber")),
      ),
    );
    last = Date.now();
    await expect
      .poll(() => pending.size === 0 && Date.now() - last >= 500, { timeout: 30_000 })
      .toBe(true);
  };
}

/** Loads the page and leaves it time to hydrate and fetch. */
async function open(page: Page, path: string, quiet: () => Promise<void>) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await page.waitForLoadState("networkidle");
  await quiet();
}

for (const region of REGIONS) {
  test(`no console error on any page, ${region || "worldwide"}`, async ({ page }) => {
    test.slow();
    const complaints = complaintsOf(page);
    const quiet = quietOf(page);
    for (const path of PATHS) await open(page, at(path, region), quiet);

    // one ad from the list, and a report made of the front page's example
    await open(page, at("/jobs", region), quiet);
    const ad = page.getByTestId("job-list").getByRole("listitem").first().getByRole("link").first();
    await open(page, (await ad.getAttribute("href"))!, quiet);
    await open(page, at("/", region), quiet);
    await page.getByRole("button", { name: "Share this result" }).click();
    await expect(page).toHaveURL(/\/r\/[\w-]+/);
    await quiet();
    await page.reload();
    await page.waitForLoadState("networkidle");
    await quiet();

    expect(complaints).toEqual([]);
  });
}
