import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const dots = (page: Page) => page.getByRole("application");
const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
const chips = (page: Page) =>
  page.getByRole("list", { name: "Skills counted as yours" }).getByRole("button");
const row = (page: Page, slot: number) => page.locator(`.field-row[data-slot="${slot}"]`);
const landed = (page: Page) => expect(dots(page)).toHaveAttribute("data-flight", "landed");

async function open(page: Page) {
  await page.goto("/");
  await landed(page);
}

const startWithMine = async (page: Page) => {
  await page.getByRole("button", { name: "Start with mine" }).click();
  await expect(chips(page)).toHaveCount(0);
  await landed(page);
};

test("three distances, left to right, under headings of one rank", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const heads = ["Further away", "One skill away", "Over the line"].map((name) =>
    page.getByRole("heading", { level: 2, name: new RegExp(`^${name}`) }),
  );
  const boxes = await Promise.all(heads.map(async (head) => (await head.boundingBox())!));
  expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x);
  expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x);
  for (const box of boxes) expect(Math.abs(box.y - boxes[0]!.y)).toBeLessThanOrEqual(1);
  await expect(page.locator(".line-label")).toHaveText("70%");
  // the count over the line is the largest figure, the count short of it plainly smaller
  const size = (id: string) =>
    page
      .locator(`main p [data-metric="${id}"]`)
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size("stack.over")).toBeGreaterThan(1.5 * (await size("stack.reach.one")));
  expect(await size("stack.reach.further")).toBe(await size("stack.reach.one"));
});

test("the three counts and the ads without a score are all the live ads", async ({ page }) => {
  await open(page);
  const read = async (id: string) =>
    Number(await page.locator(`main p [data-metric="${id}"]`).first().getAttribute("data-value"));
  const whole = async () => {
    const counts = await Promise.all(
      ["stack.reach.further", "stack.reach.one", "stack.over", "ads.unscored"].map(read),
    );
    expect(counts.reduce((sum, n) => sum + n)).toBe(await read("ads.live"));
  };
  await whole();
  await row(page, 0).locator(".field-pill").click();
  await landed(page);
  await whole();
  // and with no skills at all
  const remove = page.getByRole("button", { name: /^Remove / });
  while (await remove.count()) await remove.first().click();
  await landed(page);
  await whole();
});

test("a first skill that brings little is shown beside pairs that bring more", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  await page
    .getByRole("list", { name: /asked for most/ })
    .getByRole("button", { name: "Python" })
    .click();
  await landed(page);
  const rows = page.locator(".field-row");
  const best = (await rows.count())
    ? Number(await rows.first().locator("[data-metric]").getAttribute("data-value"))
    : 0;
  const pairs = page.getByRole("list", { name: /together/ }).getByRole("listitem");
  if (best >= 5) return expect(pairs).toHaveCount(0);
  const before = await count(page);
  const pair = pairs.first();
  const promised = Number(await pair.locator("[data-metric]").getAttribute("data-value"));
  expect(promised).toBeGreaterThan(best);
  await pair.getByRole("button").click();
  await expect(over(page)).toHaveAttribute("data-value", String(before + promised));
});

test("one skill away and over the line have dots of one size, further away smaller", async ({
  page,
}) => {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const pitch = await page.evaluate(() =>
      Object.fromEntries(
        ["over", "row0", "one", "two"].map((key) => [
          key,
          parseFloat(
            getComputedStyle(document.querySelector(`[data-dots="${key}"]`)!).getPropertyValue(
              "--p",
            ),
          ),
        ]),
      ),
    );
    expect(pitch.row0, `at ${width}`).toBe(pitch.over);
    expect(pitch.one, `at ${width}`).toBe(pitch.over);
    expect(pitch.two, `at ${width}`).toBeLessThan(pitch.over!);
  }
});

test("what has just crossed settles into the colour of the rest", async ({ page }) => {
  await open(page);
  await row(page, 0).locator(".field-pill").click();
  await landed(page);
  await expect(page.getByTestId("done")).toContainText("crossed the line.");
  await expect(page.getByTestId("done")).not.toContainText("highlighted");
  // every pixel of full ink in the pile is of one colour once the ring has faded
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
        const box = document.querySelector('[data-dots="over"]')!.getBoundingClientRect();
        const from = canvas.getBoundingClientRect();
        const scale = canvas.width / from.width;
        const { data } = canvas
          .getContext("2d")!
          .getImageData(
            (box.left - from.left) * scale,
            (box.top - from.top) * scale,
            box.width * scale,
            box.height * scale,
          );
        const colors = new Set<string>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] === 255) colors.add(`${data[i]! >> 3},${data[i + 1]! >> 3}`);
        }
        return colors.size;
      }),
    )
    .toBe(1);
});

test("starting with one's own is no loss, and every first step leads on", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  await expect(page.getByTestId("done")).toHaveCount(0);
  await expect(page.getByTestId("delta")).toHaveCount(0);
  await expect(page.getByText("fell back")).toHaveCount(0);
  const starters = page.getByRole("list", { name: /asked for most/ }).getByRole("button");
  await expect(starters).toHaveCount(6);
  await expect(page.getByRole("list", { name: /Two together do/ })).toBeVisible();

  // whichever of them is picked first, there is a next choice
  const names = await starters.allTextContents();
  for (const name of names) {
    await starters.filter({ hasText: name }).first().click();
    await landed(page);
    await expect(
      page.locator(".field-row, .field-pair, [data-testid=next-steps] li a").first(),
    ).toBeVisible();
    await page.getByRole("button", { name: `Remove ${name}` }).click();
    await landed(page);
  }
});

test("a pair takes exactly the ads it names over the line", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  const pair = page
    .getByRole("list", { name: /Two together do/ })
    .getByRole("listitem")
    .first();
  const promised = Number(await pair.locator("[data-metric]").getAttribute("data-value"));
  expect(promised).toBeGreaterThan(0);
  await pair.getByRole("button").click();
  await expect(chips(page)).toHaveCount(2);
  await expect(over(page)).toHaveAttribute("data-value", String(promised));
});

for (const way of ["Back", "Escape", "Close"] as const) {
  test(`${way} closes the list of ads and leaves the history clean`, async ({ page }) => {
    await page.goto("/methods");
    await open(page);
    const see = row(page, 0).getByRole("button", { name: /^See the / });
    const dialog = page.getByRole("dialog", { name: /moves over the line$/ });
    // twice: a step left behind by the first time would show in the second
    for (let i = 0; i < 2; i++) {
      await see.click();
      await expect(dialog).toBeVisible();
      if (way === "Back") await page.goBack();
      else if (way === "Escape") await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
      await expect(see).toBeFocused();
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/methods$/);
  });
}

test("a list of ads never reads as closed while its step is still in history", async ({ page }) => {
  await page.goto("/methods");
  await open(page);
  // Recorded at the moment the dialog closes, however soon the traversal would have finished.
  await page.evaluate(() => {
    new MutationObserver(() => {
      const state = history.state as { sheet?: boolean } | null;
      if (state?.sheet && !document.querySelector("dialog[open]"))
        document.body.dataset.stray = "true";
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ["open"] });
  });
  const see = row(page, 0).getByRole("button", { name: /^See the / });
  const dialog = page.getByRole("dialog", { name: /moves over the line$/ });
  for (const way of ["Escape", "Escape twice", "Close twice"]) {
    await see.click();
    await expect(dialog).toBeVisible();
    // Its step is in, so there is something to take out.
    await expect.poll(() => page.evaluate(() => history.state?.sheet)).toBe(true);
    if (way === "Close twice") await dialog.getByRole("button", { name: "Close" }).dblclick();
    else await page.keyboard.press("Escape");
    if (way === "Escape twice") await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  }
  await expect(page.locator("body")).not.toHaveAttribute("data-stray");
  await page.goBack();
  await expect(page).toHaveURL(/\/methods$/);
});

test("Back closes the sheet of one dot", async ({ page }) => {
  await open(page);
  await dots(page).focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("region", { name: "Selected ad" });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test("an ad opened from a list is one step back from the field", async ({ page }) => {
  await open(page);
  await row(page, 0)
    .getByRole("button", { name: /^See the / })
    .click();
  await page.getByRole("dialog").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/jobs\//);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(dots(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("on a phone, further down the rows", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  const head = (page: Page) => page.locator(".head-short, .head-over");

  async function tapFourth(page: Page) {
    await open(page);
    await row(page, 3).evaluate((e) => e.scrollIntoView({ block: "center" }));
    const before = await count(page);
    const promised = Number(await row(page, 3).locator("[data-metric]").getAttribute("data-value"));
    // the totals stay at the top of the screen
    for (const part of await head(page).all()) await expect(part).toBeInViewport({ ratio: 1 });
    await row(page, 3).locator(".field-pill").tap();
    return { before, promised };
  }

  test("the totals follow, with what was done and its way back", async ({ page }) => {
    const { before, promised } = await tapFourth(page);
    // dots set out for the pile under the count in the head
    await expect(page.locator(".flyer").first()).toBeAttached();
    await expect(over(page)).toHaveAttribute("data-value", String(before + promised));
    await expect(page.locator(".head-over")).toContainText(`+${promised}`);
    await expect(page.locator(".flyer")).toHaveCount(0);
    await expect(page.locator("[data-phone-pile]")).toHaveAttribute(
      "data-dots-drawn",
      String(before + promised),
    );
    for (const part of await head(page).all()) await expect(part).toBeInViewport({ ratio: 1 });
    const undo = page.getByRole("button", { name: "Undo from the head" });
    expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await undo.tap();
    await expect(over(page)).toHaveAttribute("data-value", String(before));
  });

  test("with reduced motion nothing flies", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { before, promised } = await tapFourth(page);
    await expect(over(page)).toHaveAttribute("data-value", String(before + promised));
    await expect(page.locator(".flyer")).toHaveCount(0);
  });
});
