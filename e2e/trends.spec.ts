import { expect, test } from "./fixtures";

const slider = (page: import("@playwright/test").Page) =>
  page.getByRole("slider", { name: "Month shown in the readout" });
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

test("draws complete and incomplete months apart and says why", async ({ page }) => {
  await page.goto("/trends");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(chips(page).first()).toBeVisible();
  const skills = await chips(page).count();
  await expect(page.locator("[data-end-label]")).toHaveCount(skills);
  await expect(page.locator('[data-span="ok"]').first()).toBeAttached();
  await expect(page.locator('[data-span="partial"]').first()).toBeAttached();
  await expect(page.locator('[data-line] path[data-status="partial"]').first()).toBeAttached();
  await expect(page.getByTestId("chart-key")).toContainText("lost ad text in the archive");
  const note = page.getByTestId("source-note");
  await expect(note).toContainText("lost whole sentences");
  await expect(note.getByRole("link")).toHaveAttribute("href", "/methods");
  await expect(page.getByRole("heading", { name: "What rose and what fell" })).toBeVisible();
});

test("opens with the fastest grower, on the chart from the start", async ({ page }) => {
  await page.goto("/trends");
  const lead = page.getByTestId("lead");
  const heading = await lead.getByRole("heading", { level: 1 }).textContent();
  const name = heading!.replace(/ grew fastest.*$/, "");
  await expect(lead.locator('[data-metric="trend.period.share"]')).toHaveCount(1);
  await expect(lead.locator('[data-metric="trend.live.share"]')).toHaveCount(1);
  await expect(lead).toContainText("of ads, 2016 to 2019");
  await expect(lead).toContainText("of ads open today");
  await expect(lead).not.toContainText("2022");
  await expect(lead.locator('[data-metric="trend.growth.top"]')).toBeVisible();
  await expect(lead).toContainText("ads open at the last read");
  await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(page.getByTestId("month-role")).toHaveText("Latest complete month of the history");
  await expect(page.locator("[data-cursor]")).toHaveCount(0);
  // The counts of months are a footnote of the chart, not the headline.
  await expect(page.getByTestId("month-counts")).toContainText("months are complete");
});

test("leaves the lines on the chart alone when one is added", async ({ page }) => {
  await open(page, "/trends?skills=java,python");
  const path = (slug: string) => page.locator(`svg[data-line="${slug}"] path`).first();
  const before = await path("java").getAttribute("d");
  await expect(page.locator('svg[data-line="java"]')).toHaveCSS("animation-name", "none");
  const box = page.getByRole("combobox", { name: "Add a skill" });
  await box.click();
  await box.pressSequentially("Docker");
  await page.getByRole("option", { name: /^Docker/ }).click();
  await expect(page.locator('svg[data-line="docker"]')).not.toHaveCSS("animation-name", "none");
  // The pointer now rests where the new chip appeared: nothing may dim or move for that.
  await expect(page.locator('svg[data-line="java"]')).toHaveCSS("opacity", "1");
  await expect(page.locator('svg[data-line="java"]')).toHaveCSS("animation-name", "none");
  expect(await path("java").getAttribute("d")).toBe(before);
});

test("draws incomplete months as a calm line, and compares what moved with today", async ({
  page,
}) => {
  await page.goto("/trends");
  const calm = page.locator('svg[data-line="java"] path[data-status="partial"]');
  await expect(calm).toHaveCount(2);
  // One point per year of the run and one at each end, not one per month.
  for (const d of await calm.evaluateAll((paths) => paths.map((p) => p.getAttribute("d")!))) {
    expect(d.split("L").length).toBeLessThanOrEqual(6);
  }
  await expect(calm.first()).toHaveCSS("opacity", "1");
  const row = page.locator("[data-mover]").first();
  await expect(row.locator('[data-metric="trend.period.share"]')).toHaveCount(2);
  await expect(row.locator('[data-metric="trend.live.share"]')).toHaveCount(1);
  await expect(row.locator('[data-metric="trend.live.change"]')).toHaveCount(1);
  await expect(page.locator("#movers")).not.toContainText("months from a busy");
});

test("keeps figures clear of every upright rule", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/trends");
    const crowded = await page.evaluate(() => {
      // The text itself, not the cell around it.
      const boxes = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const near = (rule: number, box: DOMRect, air: number) =>
        box.left - air < rule && rule < box.right + air;
      const readout = document.querySelector('[aria-labelledby="readout-title"]')!;
      const rules = [...readout.querySelectorAll("*")].flatMap((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return [
          ...(parseFloat(style.borderLeftWidth) && el.tagName !== "BUTTON" ? [box.left] : []),
          ...(parseFloat(style.borderRightWidth) && el.tagName !== "BUTTON" ? [box.right] : []),
        ];
      });
      const inReadout = [...readout.querySelectorAll("th, td, [data-metric]")].filter((el) =>
        rules.some((rule) => near(rule, boxes(el), 8)),
      );
      // In rose and fell the bars start at the zero line; names and figures stay off it.
      const inMovers = [...document.querySelectorAll("#movers li")].flatMap((row) => {
        const item = row.getBoundingClientRect();
        const zero = item.left + item.width * 0.7;
        return [...row.querySelectorAll("button, [data-metric]")].filter(
          // 5.5 px: the padding of a bar's own label, which belongs to the line.
          (el) => near(zero, boxes(el), 5.5),
        );
      });
      return [...inReadout, ...inMovers].map((el) => el.textContent);
    });
    expect(crowded).toEqual([]);
  }
});

test("draws the line at the zero of rose and fell, and nowhere else", async ({ page }) => {
  await page.goto("/trends");
  const rules = await page.evaluate(() =>
    [...document.querySelectorAll("#main, #main *")]
      .filter((el) => {
        const style = getComputedStyle(el, "::before");
        return style.display !== "none" && style.content !== "none" && style.width === "1.5px";
      })
      .map((el) => el.tagName),
  );
  expect(rules).toEqual(["UL", "UL"]);
});

test("reads out a month by arrow keys and buttons", async ({ page }) => {
  await open(page);
  const readout = page.getByRole("region", { name: /^[A-Z][a-z]{2} \d{4}$/ });
  const before = await slider(page).getAttribute("aria-valuetext");
  await slider(page).press("Home");
  await expect(readout.getByRole("heading")).toHaveText("Jan 2016");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Jan 2016, complete texts/);
  await expect(slider(page)).not.toHaveAttribute("aria-valuetext", before!);
  await slider(page).press("PageUp");
  await expect(readout.getByRole("heading")).toHaveText("Jan 2017");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(readout.getByRole("heading")).toHaveText("Feb 2017");
  await slider(page).press("End");
  await expect(page.getByTestId("month-status")).toContainText("shares are minimums");
});

test("reads out the month under the pointer or finger", async ({ page }) => {
  await open(page);
  const box = (await slider(page).boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Jan 2016/);
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await expect(slider(page)).toHaveAttribute("aria-valuenow", /^[1-9]\d\d$/);
});

test("adds and removes skills, and keeps them in the URL", async ({ page }) => {
  await open(page, "/trends?skills=python");
  await expect(chips(page)).toHaveCount(1);
  const box = page.getByRole("combobox", { name: "Add a skill" });
  await box.click();
  await box.pressSequentially("Docker");
  await page.getByRole("option", { name: /^Docker/ }).click();
  await expect(page).toHaveURL(/skills=python,docker/);
  await expect(page.locator('[data-end-label="docker"]')).toBeVisible();
  await expect(page.locator('tr[data-skill="docker"]')).toContainText("%");

  await page.reload();
  await expect(chips(page)).toHaveCount(2);
  await expect(async () => {
    await page.getByRole("button", { name: "Remove Python" }).click();
    await expect(chips(page)).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await expect(page).toHaveURL(/skills=docker$/);
});

test("stops at six skills", async ({ page }) => {
  await page.goto("/trends?skills=java,python,react,docker,linux,typescript,go");
  await expect(chips(page)).toHaveCount(6);
  await expect(page.getByText("Six skills is the most.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Add a skill" })).toHaveCount(0);
});

test("picks a period", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "2016 to 2019" }).click();
  await expect(page).toHaveURL(/to=2019-12/);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "47");
  await expect(page.locator('[data-span="partial"]')).toHaveCount(0);
  await page.getByLabel("From").selectOption("2019-01");
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "11");
  await page.getByRole("button", { name: "All months" }).click();
  await expect(page).toHaveURL(/\/trends$/);
});

test("keeps the choice when coming back", async ({ page }) => {
  await open(page, "/trends?skills=python");
  await page.getByRole("button", { name: "2016 to 2019" }).click();
  await page.getByRole("link", { name: "Stackgap", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(chips(page)).toHaveCount(1);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "47");
});

test("offers the chart as a table and as CSV", async ({ page, request }) => {
  await open(page, "/trends?skills=react,go&from=2022-08&to=2023-02");
  await page.getByText("Every month as a table").click();
  const table = page.getByRole("region", { name: "Monthly shares" });
  await expect(table.getByRole("row", { name: /^Dec 2022 complete/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /^Jan 2023 incomplete/ })).toBeVisible();

  const href = await page.getByRole("link", { name: "CSV of these skills" }).getAttribute("href");
  const csv = await (await request.get(href!)).text();
  expect(csv.split("\r\n")[0]).toBe("month,skill,status,ads,total_ads,raw_ads,share,reason");
  expect(csv).toMatch(/\n2023-01,react,partial,\d+,\d+,\d+,0\.\d+,.*sentences/);
  await expect(page.getByRole("link", { name: "CSV of everything" })).toHaveAttribute(
    "href",
    "/trends.csv",
  );
});

test("puts a riser on the chart", async ({ page }) => {
  await open(page, "/trends?skills=java");
  const add = page.getByRole("button", { name: /^Add .+ to the chart$/ }).first();
  const name = (await add.getAttribute("aria-label"))!.replace(/^Add (.+) to the chart$/, "$1");
  await add.click();
  await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `${name} is on the chart` })).toBeDisabled();
});

test("says so when a line cannot be loaded, and retries", async ({ page }) => {
  await open(page, "/trends?skills=java");
  await page.route("**/api/graphql", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page
    .getByRole("button", { name: /^Add .+ to the chart$/ })
    .first()
    .click();
  const alert = page.getByRole("alert").filter({ hasText: "A line did not load." });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/graphql");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-end-label]")).toHaveCount(2);
});

test("fits a phone, with targets a finger can hit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // No column beside the introduction; today's shares end the chart.
  const intro = (await page.getByTestId("lead").boundingBox())!;
  expect(intro.width).toBeGreaterThan(340);
  await expect(page.locator("[data-live]")).toBeVisible();
  const small = await page.locator("main").evaluate((main) =>
    [...main.querySelectorAll("button, select, summary, input, a")]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ text: el.textContent, h: el.getBoundingClientRect().height }))
      .filter((el) => el.h < 44),
  );
  expect(small).toEqual([]);
});
