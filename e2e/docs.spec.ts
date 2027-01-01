import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { REPOSITORY_URL } from "../src/lib/repository";
import { freshPage } from "./pages";

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("an example query runs against the live API and can be edited", async ({ page }) => {
  await page.goto("/data");
  const reply = page.getByRole("region", { name: "Reply" });
  // The default example's reply is there before anything is run, and agrees with the page.
  await expect(page.locator('header [data-metric="ads.live"]')).toBeVisible();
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
  await expect(
    page.getByRole("link", { name: "Download the Swedish history as CSV" }),
  ).toHaveAttribute("href", "/trends.csv?data=sweden");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/data$/);
});

test("the footer leads an employer to how its ads are removed", async ({ page }) => {
  await page.goto("/methods");
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Employers can have their ads removed" })
    .click();
  await expect(page).toHaveURL(/\/data#removal$/);
  const passage = page.locator("#removal");
  await expect(passage.getByRole("heading")).toBeInViewport();
  await expect(passage).toContainText("An issue is public");
  await expect(passage.getByRole("link", { name: /open an issue/ })).toHaveAttribute(
    "href",
    `${REPOSITORY_URL}/issues/new`,
  );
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
  const picture = page.getByTestId("match-picture");
  // the sum is the ad's own: the held weights over all of them is the match beside it
  const values = (id: string) =>
    picture
      .locator(`[data-sum] [data-metric="${id}"]`)
      .evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute("data-value"))));
  await expect(picture.locator('[data-sum] [data-metric="job.weight"]').first()).toBeVisible();
  const held = (await values("job.weight")).reduce((a, b) => a + b, 0);
  const [total] = await values("job.weight.total");
  const [percent] = await values("job.match");
  expect(percent).toBe(Math.floor((100 * held) / total!));
  await expect(picture.locator("[data-sum]")).toContainText(
    percent! >= 70 ? "a match" : /skills? away/,
  );
  await expect(picture.locator("[data-bar] [data-block]").first()).toBeVisible();

  await expect(page.getByRole("heading", { name: "Worked example" })).toBeVisible();
  // the long parts are folded, the headline accuracy is not
  const folds = page.locator("details[data-fold]");
  await expect(folds).toHaveCount(2);
  for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute("open", /.*/);
  await expect(page.getByTestId("evaluation").getByText("Recall", { exact: true })).toBeVisible();
  await page.getByText("Each query, with its SQL").click();
  const entry = page.locator("#numbers details details").filter({ hasText: "ads.unscored" });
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

test("document pages and the 404 page fit a phone", async ({ page: opened }) => {
  let page = opened;
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/data", "/methods", "/no-such-page"]) {
    page = await freshPage(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await fitsWidth(page), path).toBe(true);
  }
});

for (const width of [390, 1024, 1440]) {
  test(`the default reply is shown whole at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/data");
    const reply = page.getByRole("region", { name: "Reply" });
    await expect(reply).toContainText('"liveAds"');
    const hidden = await reply.evaluate((box) => box.scrollHeight - box.clientHeight);
    expect(hidden).toBeLessThanOrEqual(0);
    // a longer reply scrolls inside, so the box can be reached by keyboard
    await expect(reply).toHaveAttribute("tabindex", "0");
  });
}

test("the contents stand under the intro, before the example, on a phone and wide", async ({
  page,
}) => {
  const firsts = { "/methods": "match-picture", "/data": "query" } as const;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, first] of Object.entries(firsts)) {
      await page.goto(path);
      const nav = page.getByRole("navigation", { name: "On this page" });
      const example = first === "query" ? page.locator("#query") : page.getByTestId(first);
      await expect(nav.getByRole("link").first()).toBeVisible();
      await expect(example).toBeVisible();
      const above = (await nav.boundingBox())!;
      expect(above.y + above.height).toBeLessThanOrEqual((await example.boundingBox())!.y);
      for (const link of await nav.getByRole("link").all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
      }
    }
  }
});

test("a link to a folded section opens it", async ({ page }) => {
  await page.goto("/methods#numbers");
  await expect(page.locator("#numbers details[data-fold]")).toHaveAttribute("open", "");
  const accuracy = page.locator("#accuracy details[data-fold]");
  await expect(accuracy).not.toHaveAttribute("open", /.*/);
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Accuracy" })
    .click();
  await expect(accuracy).toHaveAttribute("open", "");
});
