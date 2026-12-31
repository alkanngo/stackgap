/** One step for one stack: /, a report of it and /methods name the same, with the same number. */
import { expect, test } from "./fixtures";

const SOURCES = "company boards we chose and Sweden’s public job site, not every ad there is.";

test("names the same best step for the example stack on /, in a report and on /methods", async ({
  page,
}) => {
  await page.goto("/");
  const best = page.locator("button, a").filter({ has: page.locator(".next-best") });
  await expect(best).toBeVisible();
  const name = (await best.locator(".next-name").textContent())!.trim();
  const count = (await best
    .locator(".next-count [data-metric], .next-count output")
    .first()
    .getAttribute("data-value"))!;
  expect(Number(count)).toBeGreaterThan(0);
  await expect(page.locator(".field-source")).toContainText(SOURCES);

  await page.getByRole("button", { name: "Share this result" }).click();
  await expect(page).toHaveURL(/\/r\/[\w-]+/);
  const first = page.locator('section[aria-labelledby="next"] li').first();
  await expect(first).toContainText(name);
  await expect(first).toContainText(`+${count} more`);
  await expect(page.locator("main")).toContainText(SOURCES);

  await page.goto("/methods");
  const section = page.locator("section#next");
  await expect(section.getByText(name, { exact: true })).toBeVisible();
  await expect(section.locator(`[data-metric^="stack."][data-value="${count}"]`)).toBeVisible();

  await page.goto("/jobs");
  await expect(page.locator("[data-region-note]")).toContainText(SOURCES);
});
