import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

type Count = "stack.over" | "stack.reach.one" | "stack.reach.further";
const value = (page: Page, id: Count) => page.locator(`main p [data-metric="${id}"]`).first();
const count = async (page: Page, id: Count) =>
  Number(await value(page, id).getAttribute("data-value"));
const rows = (page: Page) =>
  page
    .getByRole("list", { name: "Skills that move ads over the line" })
    .getByRole("button", { name: /^Add / });
const chips = (page: Page) =>
  page.getByRole("list", { name: "Skills counted as yours" }).getByRole("button");
const dots = (page: Page) => page.getByRole("application");

/** The page with its dots drawn and the saved skills read. */
async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
}

/** The count the first row promises, read before choosing it. */
async function promised(page: Page) {
  const row = page.locator('.field-row[data-slot="0"] [data-metric="stack.moved"]');
  return Number(await row.getAttribute("data-value"));
}

test("adding the next skill moves exactly the promised ads, and undo, redo, reset", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("heading", { name: /^Example/ })).toBeVisible();
  const before = await count(page, "stack.over");
  const short = async () =>
    (await count(page, "stack.reach.one")) + (await count(page, "stack.reach.further"));
  const were = await short();
  const gain = await promised(page);
  expect(gain).toBeGreaterThan(0);

  await rows(page).first().click();
  await expect(value(page, "stack.over")).toHaveAttribute("data-value", String(before + gain));
  await expect.poll(short).toBe(were - gain);
  await expect(page.getByRole("status").filter({ hasText: "crossed the line" })).toBeAttached();
  // the rest of the stack is still the example's
  await expect(page.getByRole("heading", { name: /^Example, with .+ added$/ })).toBeVisible();
  // focus stays on the row that was pressed, which says what it did
  await expect(page.locator(".field-row .field-pill").first()).toBeFocused();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(value(page, "stack.over")).toHaveAttribute("data-value", String(before));
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(value(page, "stack.over")).toHaveAttribute("data-value", String(before + gain));
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(value(page, "stack.over")).toHaveAttribute("data-value", String(before));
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
  const search = page.getByRole("combobox", { name: "Add a skill you know" });
  await search.fill("kubern");
  await search.press("Enter");
  await expect(chips(page)).toHaveCount(total + 1);
  await page.reload();
  await expect(chips(page)).toHaveCount(total + 1);
  await expect(page.getByRole("heading", { name: "Example, with Kubernetes added" })).toBeVisible();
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
  await page.getByRole("button", { name: /^List / }).click();
  const dialog = page.getByRole("dialog", { name: "Ads over the line" });
  await expect(dialog.getByRole("link").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the table states the same counts", async ({ page }) => {
  await open(page);
  const over = await count(page, "stack.over");
  await page.getByText("Read the field as a table").click();
  const table = page.getByRole("table", { name: "The groups of dots" });
  await expect(
    table.getByRole("row", { name: /^Over the line/ }).locator("[data-metric]"),
  ).toHaveAttribute("data-value", String(over));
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
    const before = await count(page, "stack.over");
    const gain = await promised(page);
    await rows(page).first().click();
    await expect(value(page, "stack.over")).toHaveAttribute("data-value", String(before + gain));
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
    const label = page.getByText(/ads need two more skills/);
    // mid-screen: the dots below the label must be on the screen too
    await label.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const box = (await label.boundingBox())!;
    // the dots of the group start under its label, which ends where they do, at the line
    await page.touchscreen.tap(box.x + box.width - 30, box.y + box.height + 20);
    const dialog = page.getByRole("dialog", { name: "Two skills short" });
    await expect(dialog.getByRole("link").first()).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).tap();
    await expect(dialog).toBeHidden();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the counts change at once", async ({ page }) => {
    await open(page);
    const before = await count(page, "stack.over");
    const gain = await promised(page);
    await rows(page).first().click();
    expect(await count(page, "stack.over")).toBe(before + gain);
  });
});
