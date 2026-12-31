/** A region in the address stays in it: on every link between the pages, and through every move. */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const REGION = "north-america";

const inRegion = (address: string) => new URL(address).searchParams.get("region") === REGION;

/** Every link of the page to another page of the site; files and places on the page are none. */
async function links(page: Page) {
  const all = await page
    .locator("a[href]")
    .evaluateAll((anchors) =>
      anchors
        .filter((a) => !a.getAttribute("href")!.startsWith("#"))
        .map((a) => (a as HTMLAnchorElement).href),
    );
  return all.filter((href) => {
    const url = new URL(href);
    return (
      url.origin === new URL(page.url()).origin && !/^\/(api\/|trends\.csv)/.test(url.pathname)
    );
  });
}

async function keeps(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
  const found = await links(page);
  // the header, the footer and more
  expect(found.length, page.url()).toBeGreaterThanOrEqual(7);
  expect(
    found.filter((href) => !inRegion(href)),
    page.url(),
  ).toEqual([]);
}

const PATHS = [
  "/",
  "/?skills=android",
  "/jobs",
  "/jobs?skills=react,typescript",
  "/jobs?view=saved",
  "/jobs?skills=cobol&over=1",
  "/trends",
  "/trends?data=sweden",
  "/data",
  "/methods",
  "/jobs/no-such-ad",
  "/no-such-page",
];

const at = (path: string) => `${path}${path.includes("?") ? "&" : "?"}region=${REGION}`;

test("every link of every page keeps the region", async ({ page }) => {
  test.slow();
  for (const path of PATHS) {
    await page.goto(at(path));
    await keeps(page);
  }
});

test("an ad, a report and the views of the trends keep it", async ({ page }) => {
  test.slow();
  // an ad, reached from the list
  await page.goto(at("/jobs?skills=react,typescript"));
  // the title of a row: a heading in the list may hold links of its own
  await page.getByTestId("job-list").locator("article h2 a").first().click();
  await expect(page).toHaveURL(/\/jobs\/[^?]+/);
  await keeps(page);
  await page.getByRole("link", { name: "Change skills" }).click();
  await expect(page).toHaveURL(/\/\?/);
  expect(inRegion(page.url())).toBe(true);

  // a report made from the front page
  await page.goto(at("/"));
  await page.getByRole("button", { name: "Share this result" }).click();
  await expect(page).toHaveURL(/\/r\/[\w-]+/);
  await keeps(page);
  // the ads it names, in another region's block too
  const report = new URL(page.url()).pathname;
  for (const region of ["north-america", "europe"]) {
    await page.goto(`${report}?region=${region}`);
    const ads = page.locator('main a[href^="/jobs/"]');
    await expect(ads.first()).toBeVisible();
    for (const href of await ads.evaluateAll((all) => all.map((a) => a.getAttribute("href")!))) {
      expect(href).toContain(`region=${region}`);
    }
  }

  // the other view, and a skill added there
  await page.goto(at("/trends"));
  await page.getByRole("navigation", { name: "Data source" }).getByText("Sweden").click();
  await expect(page).toHaveURL(/data=sweden/);
  expect(inRegion(page.url())).toBe(true);
  for (const path of ["/trends", "/trends?data=sweden"]) {
    await page.goto(at(path));
    const before = page.url();
    const box = page.getByRole("combobox", { name: /skill/i }).first();
    await box.fill("Kotlin");
    await page
      .getByRole("option", { name: /^Kotlin\b/ })
      .first()
      .click();
    await expect(page).not.toHaveURL(before);
    expect(inRegion(page.url()), page.url()).toBe(true);
    await keeps(page);
  }
});
