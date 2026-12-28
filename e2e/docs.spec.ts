import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("an example query runs against the live API and can be edited", async ({ page }) => {
  await page.goto("/data");
  const reply = page.getByRole("region", { name: "Reply" });
  // The default example's reply is there before anything is run, and agrees with the page.
  const live = await page.locator('header [data-metric="ads.live"]').getAttribute("data-value");
  await expect(reply).toContainText(`"liveAds": ${live}`);
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(page.getByRole("status").filter({ hasText: "HTTP 200" })).toBeVisible();
  await expect(reply).toContainText('"liveAds"');

  await page.getByLabel("Query (editable)").fill("{ noSuchField }");
  await expect(page.getByText("Reply to the previous query")).toBeVisible();
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(reply).toContainText("Cannot query field");

  await page.getByRole("button", { name: "Reset" }).click();
  // The reply stays, and says it answers another text than the one now in the box.
  await expect(reply).toContainText("Cannot query field");
  await expect(page.getByText("Reply to the previous query")).toBeVisible();
  await expect(page.getByLabel("Query (editable)")).toHaveValue(/stats/);

  await page.getByRole("radio", { name: "Best matches" }).check({ force: true });
  await page.getByLabel("Query (editable)").press("Control+Enter");
  await expect(reply).toContainText('"totalCount"');
});

test("a rate limited query says when to try again", async ({ page }) => {
  await page.route("**/api/graphql", (route) =>
    route.fulfill({ status: 429, headers: { "Retry-After": "30" }, json: { errors: [] } }),
  );
  await page.goto("/data");
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(page.getByRole("status")).toContainText("Try again in 30 seconds");
});

test("the data page states limits, sources and the CSV file", async ({ page }) => {
  await page.goto("/data");
  await expect(page.getByTestId("limits")).toContainText("Query depth");
  await expect(page.getByRole("heading", { name: "Sources and licences" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download the history as CSV" })).toHaveAttribute(
    "href",
    "/trends.csv",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/data$/);
});

test("shows addresses on the host the visitor reached", async ({ page, baseURL, request }) => {
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || baseURL!).origin;
  await page.goto("/data");
  await expect(page.getByText(`curl -s ${origin}/api/graphql`)).toBeVisible();
  expect(await (await request.get("/robots.txt")).text()).toContain(`${origin}/sitemap.xml`);
  expect(await (await request.get("/sitemap.xml")).text()).toContain(`<loc>${origin}/trends</loc>`);
});

test("methods explains the rule with a real ad and shows each query", async ({ page }) => {
  await page.goto("/methods");
  const example = page.getByTestId("worked-example");
  await expect(example).toContainText("short of the line");
  await expect(example).toContainText("over the line");
  // The blocks carry no text for the line to strike through; their names are listed below.
  await expect(example.locator("figure [data-legend]")).toHaveCount(2);
  const struck = await example.locator("figure").evaluateAll((figures) =>
    figures.flatMap((figure) => {
      const rule = figure.querySelector("div[aria-hidden] > .absolute")!.getBoundingClientRect();
      return [...figure.querySelectorAll("[data-legend] li")]
        .filter((li) => li.getBoundingClientRect().right > rule.x)
        .map((li) => li.textContent);
    }),
  );
  expect(struck).toEqual([]);
  const [before, after] = await example
    .locator('[data-metric="job.match"]')
    .evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute("data-value"))));
  expect(before).toBeLessThan(70);
  expect(after).toBeGreaterThanOrEqual(70);

  const entry = page.locator("details").filter({ hasText: "ads.unscored" });
  await entry.locator("summary").click();
  await expect(entry.getByRole("region", { name: /SQL for/ })).toContainText("select count(*)");

  await expect(page.getByTestId("known-faults")).toContainText("counted twice");
  await expect(page.getByTestId("evaluation")).toContainText("Precision");
  await expect(page.getByText("The labels are AI-made.")).toBeVisible();
});

test("the contents links lead to their sections", async ({ page }) => {
  await page.goto("/methods");
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Privacy" })
    .click();
  await expect(page).toHaveURL(/#privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeInViewport();
});

test("document pages and the 404 page fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/data", "/methods", "/no-such-page"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await fitsWidth(page), path).toBe(true);
  }
});
