/** The view /trends opens on: Hacker News by quarter. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const slider = (page: import("@playwright/test").Page) =>
  page.getByRole("slider", { name: "Quarter shown in the readout" });
const chips = (page: import("@playwright/test").Page) =>
  page.getByRole("list", { name: "Skills on the chart" }).getByRole("button");

/** The islands are interactive once React has hydrated: a key press moves the readout. */
async function open(page: import("@playwright/test").Page, path = "/trends") {
  await page.goto(path);
  await expect(async () => {
    await slider(page).press("Home");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "0", { timeout: 250 });
  }).toPass();
  await slider(page).press("End");
}

test("opens on Hacker News: the lean, the finding, three lines and every quarter's posts", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByTestId("lean")).toHaveText(
    "Hacker News leans towards US and startup jobs, and is not a sample of the job market.",
  );
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/ grew [\d.a-z-]+fold in Hacker News hiring posts$/);
  await expect(page.getByTestId("lead").locator("p")).toContainText(/in 2016\./);
  await expect(chips(page)).toHaveCount(3);
  await expect(page.locator("[data-end-label]")).toHaveCount(3);
  // 2016-Q1 to 2026-Q4: a bar of posts for each.
  await expect(page.locator("[data-bar]")).toHaveCount(44);
  // Read on 2027-01-01: every quarter is over. The mark of one that is not: hn-unfinished.test.
  await expect(page.getByTestId("unfinished")).toHaveCount(0);
  await expect(page.getByTestId("quarter-posts")).toContainText(
    /^\d+ posts in 3 monthly threads\.$/,
  );
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Q4 2026, \d+ posts/);
  await expect(page.getByTestId("movers-rule")).toContainText(
    "2016, the first full year, against the last four full quarters, 2026.",
  );
  await expect(page.getByTestId("movers-rule")).toContainText("at least 50 posts");
  await expect(page.getByTestId("hn-accuracy")).toContainText("AI-made labels");
  await expect(page.getByTestId("hn-accuracy")).toContainText("40 posts");
  // Nothing of the Swedish history: no month, no archive warning.
  await expect(page.locator('[data-metric^="trend.month"]')).toHaveCount(0);
  await expect(page.locator('[data-metric^="trend.period"]')).toHaveCount(0);
  await expect(page.getByTestId("source-note")).not.toContainText("archive");
});

test("switches to Sweden and back, and keeps the skills of the address", async ({ page }) => {
  await open(page, "/trends?skills=java,go");
  const views = page.getByRole("navigation", { name: "Data source" });
  await expect(views.getByRole("link", { name: "Hacker News" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await views.getByRole("link", { name: "Sweden" }).click();
  await expect(page).toHaveURL(/\/trends\?data=sweden&skills=java,go$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Swedish IT job ads");
  await expect(chips(page)).toHaveCount(2);
  await expect(page.getByTestId("lean")).toHaveCount(0);
  await expect(page.locator('[data-metric^="trend.hn"]')).toHaveCount(0);
  await views.getByRole("link", { name: "Hacker News" }).click();
  await expect(page).toHaveURL(/\/trends\?skills=java,go$/);
  await expect(page.getByTestId("lean")).toBeVisible();
});

test("an old link that names months opens Sweden", async ({ page }) => {
  await page.goto("/trends?from=2022-08&to=2023-02&skills=react");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Swedish IT job ads");
  await page.goto("/trends?skills=react");
  await expect(page.getByTestId("lean")).toBeVisible();
});

test("compares skills: a toggle in the table and the box add a line", async ({ page }) => {
  await open(page, "/trends?skills=python");
  const row = page.locator('[data-mover="typescript"]');
  await row.getByRole("button", { name: /^Add to chart/ }).click();
  await expect(page).toHaveURL(/\/trends\?skills=python,typescript$/);
  await expect(row.getByRole("button", { name: /^In chart/ })).toBeVisible();
  await expect(page.locator('[data-line="typescript"]')).toBeAttached();
  await expect(page.getByTestId("readout").locator("tbody tr")).toHaveCount(2);
  const box = page.getByRole("combobox", { name: "Add a skill" });
  await box.click();
  await box.pressSequentially("Docker");
  await page.getByRole("option", { name: /^Docker/ }).click();
  await expect(page.locator('[data-line="docker"]')).toBeAttached();
  await page.getByRole("button", { name: "Remove Docker" }).click();
  await expect(page.locator('[data-line="docker"]')).toHaveCount(0);
  const href = await page.getByRole("link", { name: "CSV of these skills" }).getAttribute("href");
  expect(href).toBe("/trends.csv?skills=python,typescript");
});

test("reads every quarter with the keyboard, and as a table", async ({ page }) => {
  await open(page);
  await slider(page).press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Q1 2016, \d+ posts\. /);
  await slider(page).press("ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Q2 2016/);
  await slider(page).press("PageUp");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Q2 2017/);
  await expect(page.getByRole("heading", { name: "Q2 2017" })).toBeVisible();
  await page.getByRole("button", { name: "Previous quarter" }).click();
  await expect(page.getByRole("heading", { name: "Q1 2017" })).toBeVisible();
  await page.getByText("Every quarter as a table").click();
  const rows = page.getByRole("region", { name: "Quarterly shares" }).locator("tbody tr");
  await expect(rows).toHaveCount(44);
  await expect(rows.first()).toContainText("Q4 2026");
  await expect(rows.first()).not.toContainText("not over");
  await expect(rows.first().locator('[data-metric="trend.hn.quarter.total"]')).toHaveText(/\d+/);
});

for (const width of [390, 1440]) {
  test(`fits ${width} px in both schemes, with touch targets and no axe fault`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wider).toBeLessThanOrEqual(0);
      const found = await new AxeBuilder({ page }).analyze();
      expect(found.violations.filter((v) => /serious|critical/.test(v.impact ?? ""))).toEqual([]);
    }
    for (const target of [
      page.getByRole("link", { name: "Sweden", exact: true }),
      page.getByRole("button", { name: "Previous quarter" }),
      page.locator('[data-mover] button[aria-pressed="false"]').first(),
      chips(page).first(),
    ]) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
    }
    // No two names at the right edge over each other.
    const boxes = await page
      .locator("[data-end-label]")
      .evaluateAll((all) =>
        all.map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top),
      );
    for (const [i, box] of boxes.slice(1).entries()) {
      expect(box.top).toBeGreaterThanOrEqual(boxes[i]!.bottom - 1);
    }
  });
}
