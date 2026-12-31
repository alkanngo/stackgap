/**
 * No page complains in the console, in any region: above all no hydration error, which React
 * throws when the server's words differ from the browser's (country names once did).
 */
import type { Page } from "@playwright/test";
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

/** Loads the page and leaves it time to hydrate and fetch. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await page.waitForLoadState("networkidle");
}

for (const region of REGIONS) {
  test(`no console error on any page, ${region || "worldwide"}`, async ({ page }) => {
    test.slow();
    const complaints = complaintsOf(page);
    for (const path of PATHS) await open(page, at(path, region));

    // one ad from the list, and a report made of the front page's example
    await open(page, at("/jobs", region));
    const ad = page.getByTestId("job-list").getByRole("listitem").first().getByRole("link").first();
    await open(page, (await ad.getAttribute("href"))!);
    await open(page, at("/", region));
    await page.getByRole("button", { name: "Share this result" }).click();
    await expect(page).toHaveURL(/\/r\/[\w-]+/);
    await page.reload();
    await page.waitForLoadState("networkidle");

    expect(complaints).toEqual([]);
  });
}
