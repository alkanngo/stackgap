import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
const rows = (page: Page) =>
  page.getByRole("list", { name: "Skills that move ads over the line" }).getByRole("button");
const chips = (page: Page) => page.getByRole("list", { name: "Skills counted as yours" });
const dots = (page: Page) => page.getByRole("application");
const delta = (page: Page) => page.getByTestId("delta");
const fresh = (page: Page) =>
  page.getByRole("list", { name: "Best matches" }).getByText("new", { exact: true });

async function open(page: Page) {
  await page.goto("/");
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
}

const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
const gain = async (page: Page) =>
  Number(await rows(page).first().locator("[data-metric]").getAttribute("data-value"));

/** Clicks the first row and reads, frame by frame, what is on screen until the dots land. */
const watchFirstRow = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ opacity: number; totals: string[]; ms: number }>((done) => {
        const field = document.querySelector('[role="application"]') as HTMLElement;
        const total = document.querySelector('main p [data-metric="stack.over"]')!;
        const totals = new Set<string>();
        let opacity = 1;
        const started = performance.now();
        const frame = () => {
          for (const item of document.querySelectorAll('[aria-label="Best matches"] li')) {
            let seen = 1;
            for (let e: Element | null = item; e; e = e.parentElement) {
              seen *= Number(getComputedStyle(e).opacity);
            }
            opacity = Math.min(opacity, seen);
          }
          totals.add(total.textContent!);
          const ms = performance.now() - started;
          if (ms > 1200 && field.dataset.flight === "landed") {
            done({ opacity, totals: [...totals], ms });
          } else requestAnimationFrame(frame);
        };
        document.querySelector<HTMLButtonElement>(".field-pill")!.click();
        requestAnimationFrame(frame);
      }),
  );

test("the crossing: dots land, totals count along, the difference stays, the list never fades", async ({
  page,
}) => {
  await open(page);
  const before = await count(page);
  const added = await gain(page);
  await expect(delta(page)).toHaveCount(0);

  const seen = await watchFirstRow(page);
  expect(seen.opacity).toBe(1);
  // counted up with the landing dots, not switched in one step
  expect(seen.totals.length).toBeGreaterThan(2);
  await expect(over(page)).toHaveAttribute("data-value", String(before + added));
  await expect(over(page)).toHaveText((before + added).toLocaleString("en-US"));
  await expect(delta(page)).toHaveText(`+${added.toLocaleString("en-US")}`);
  await expect(fresh(page).first()).toBeVisible();

  // and backwards
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  await expect(delta(page)).toHaveText(`−${added.toLocaleString("en-US")}`);
  await expect(over(page)).toHaveText(before.toLocaleString("en-US"));
  await expect(fresh(page)).toHaveCount(0);
});

test("a flight can be interrupted", async ({ page }) => {
  await open(page);
  const before = await count(page);
  await rows(page).first().click();
  await expect(dots(page)).toHaveAttribute("data-flight", "flying");
  await page.keyboard.press("Control+z");
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  await expect(over(page)).toHaveText(before.toLocaleString("en-US"));
});

test("with reduced motion the final state and the difference are there at once", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const before = await count(page);
  const added = await gain(page);
  await rows(page).first().click();
  expect(await count(page)).toBe(before + added);
  expect(await dots(page).getAttribute("data-flight")).toBe("landed");
  expect(await delta(page).textContent()).toBe(`+${added.toLocaleString("en-US")}`);
});

test("rows line up, say their sentence, and explain shared ads", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Each dot is one live ad.")).toBeVisible();
  await expect(rows(page).first()).toHaveText(/^Learn .+\+[\d,]+ ads$/);
  const boxes = await Promise.all((await rows(page).all()).map((row) => row.boundingBox()));
  expect(new Set(boxes.map((box) => `${box!.x} ${box!.width}`)).size).toBe(1);
  await expect(
    rows(page)
      .filter({ hasText: /\d shared with / })
      .first(),
  ).toBeVisible();
});

test("keyboard focus on the field draws no upright rules, and the note keeps off the totals", async ({
  page,
}) => {
  await open(page);
  await dots(page).focus();
  await page.keyboard.press("Home");
  await expect(dots(page)).toHaveCSS("outline-style", "none");
  await expect(dots(page)).not.toHaveCSS("box-shadow", "none");
  const note = (await page.getByTestId("dot-note").boundingBox())!;
  const total = (await over(page).boundingBox())!;
  expect(note.y).toBeGreaterThanOrEqual(total.y + total.height);
});

test("with no skills, six common ones are a tap away", async ({ page }) => {
  await open(page);
  const remove = page.getByRole("button", { name: /^Remove / });
  while (await remove.count()) await remove.first().click();
  const starters = page.getByRole("list", { name: /asked for most/ }).getByRole("button");
  await expect(starters).toHaveCount(6);
  for (const starter of await starters.all()) await expect(starter).toBeInViewport({ ratio: 0.99 });
  const name = (await starters.first().textContent())!;
  await starters.first().click();
  await expect(chips(page).getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(starters).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("chips wrap, and the crossing and its best matches are on the first screen", async ({
    page,
  }) => {
    await open(page);
    await rows(page).first().tap();
    await expect(dots(page)).toHaveAttribute("data-flight", "landed");
    expect(
      await chips(page).evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0);
    await expect(delta(page)).toBeInViewport({ ratio: 1 });
    const best = page.getByRole("list", { name: "Best matches" }).locator('li[data-slot="0"]');
    await expect(best).toBeInViewport({ ratio: 1 });
    for (const slot of [1, 2]) {
      await expect(page.locator(`li[data-slot="${slot}"].best-row`)).toBeInViewport({ ratio: 1 });
    }
  });
});
