import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  chips,
  count,
  dots,
  groups,
  open,
  over,
  promised,
  search,
  note,
  steps as rows,
} from "./field-helpers";

/** Every scored ad short of the line, as the groups count them. */
const short = async (page: Page) => (await groups(page)).reduce((sum, n) => sum + n, 0);

test("adding the next skill moves exactly the promised ads, and undo, redo, reset", async ({
  page,
}) => {
  await open(page);
  await expect(note(page)).toHaveText("This is an example.", { useInnerText: true });
  const before = await count(page);
  const were = await short(page);
  const gain = await promised(page);
  expect(gain).toBeGreaterThan(0);

  await rows(page).first().click();
  await expect(over(page)).toHaveAttribute("data-value", String(before + gain));
  await expect.poll(() => short(page)).toBe(were - gain);
  await expect(page.getByRole("status").filter({ hasText: /from / })).toBeAttached();
  // the rest of the stack is still the example's
  await expect(note(page)).toHaveText(/an example, with .+ added\.$/, { useInnerText: true });
  // the focus stays in the slot of the step, on the way back from it
  await expect(
    page
      .locator(".field-row .field-pill")
      .first()
      .getByRole("button", { name: /^Undo adding/ }),
  ).toBeFocused();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(over(page)).toHaveAttribute("data-value", String(before + gain));
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  await expect(page.getByRole("button", { name: "Reset" })).toBeFocused();
});

test("keyboard undo and redo, and a removed chip hands focus on", async ({ page }) => {
  await open(page);
  const total = await chips(page).count();
  await chips(page).first().press("Enter");
  await expect(chips(page)).toHaveCount(total - 1);
  await expect(chips(page).first()).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(chips(page)).toHaveCount(total);
  await page.keyboard.press("Control+Shift+z");
  await expect(chips(page)).toHaveCount(total - 1);
});

test("a searched skill is added and remembered", async ({ page }) => {
  await open(page);
  const total = await chips(page).count();
  await search(page).fill("kubern");
  await search(page).press("Enter");
  await expect(chips(page)).toHaveCount(total + 1);
  await page.reload();
  await expect(chips(page)).toHaveCount(total + 1);
  await expect(note(page)).toHaveText("This is an example, with Kubernetes added.", {
    useInnerText: true,
  });
});

test("arrow keys walk the dots, Enter opens the ad, Escape closes", async ({ page }) => {
  await open(page);
  await dots(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("dot-note")).toContainText("% match");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("dot-note")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("region", { name: "Selected ad" });
  await expect(sheet).toBeFocused();
  await expect(sheet.getByRole("link", { name: "Ad details" })).toHaveAttribute(
    "href",
    /^\/jobs\/[a-z]+%3A/,
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(dots(page)).toBeFocused();
});

test("the ads over the line can be listed", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^See all/ }).click();
  const dialog = page.getByRole("dialog", { name: "Ads you match" });
  await expect(dialog.getByRole("link").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the table states the same counts", async ({ page }) => {
  await open(page);
  const total = await count(page);
  await page.getByText("Read the field as a table").click();
  const table = page.getByRole("table", { name: "The groups of dots" });
  await expect(
    table.getByRole("row", { name: /^Ads you match/ }).locator("[data-metric]"),
  ).toHaveAttribute("data-value", String(total));
});

test("choosing a skill shifts nothing, at phone width too", async ({ page, browserName }) => {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await open(page);
    const field = page.getByText("Read the field as a table");
    const top = async () => (await field.boundingBox())!.y;
    const start = await top();
    const before = await count(page);
    const gain = await promised(page);
    await rows(page).first().click();
    await expect(over(page)).toHaveAttribute("data-value", String(before + gain));
    expect(await top(), `${browserName} ${size.width}`).toBe(start);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Reset" }).click();
  }
});

test.describe("by touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("a tap on a group of dots lists its ads", async ({ page }) => {
    await open(page);
    const label = page.locator(".group-label:visible").filter({ hasText: "2 skills away" });
    // mid-screen: the dots below the label must be on the screen too
    await label.evaluate((element) => element.scrollIntoView({ block: "center" }));
    // the dots of the group are the block under its words
    const block = (await page.locator('[data-dots="two"]').boundingBox())!;
    await page.touchscreen.tap(block.x + block.width / 2, block.y + block.height / 2);
    const dialog = page.getByRole("dialog", { name: "2 skills away" });
    await expect(dialog.getByRole("link").first()).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).tap();
    await expect(dialog).toBeHidden();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the counts change at once", async ({ page }) => {
    await open(page);
    const before = await count(page);
    const gain = await promised(page);
    await rows(page).first().click();
    expect(await count(page)).toBe(before + gain);
  });
});
