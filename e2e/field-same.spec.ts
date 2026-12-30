/** The same skills on the same screen give the same field, whatever was drawn before. */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { adding, dots, landed, open, search } from "./field-helpers";

const WIDTHS = [390, 768, 1024, 1280, 1440];
const size = (width: number) => ({ width, height: width < 640 ? 844 : 900 });

const stored = (page: Page, skills: string[]) =>
  page.addInitScript(
    (s) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills: s })),
    skills,
  );

/** Every box the dots are drawn in and every size of dot, once two frames have passed. */
const drawing = (page: Page) =>
  page.evaluate(async () => {
    for (let k = 0; k < 2; k++) await new Promise((done) => requestAnimationFrame(done));
    const field = document.querySelector<HTMLElement>("[data-field]")!;
    const from = field.getBoundingClientRect();
    const boxes = [...document.querySelectorAll<HTMLElement>("[data-dots]")].flatMap((box) => {
      const { left, top, width, height } = box.getBoundingClientRect();
      if (width === 0) return [];
      return [[box.dataset.dots, left - from.left, top - from.top, width, height].join(" ")];
    });
    return { field: [from.width, from.height].join(" "), boxes, dots: field.dataset.dotSizes };
  });

async function choose(page: Page, name: string) {
  await (await adding(page)).fill(name);
  await expect(page.getByRole("option", { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  await search(page).press("Enter");
}

/** What the field sets on the stage, the page has at once: the drawing reads it back to go on. */
test("a size the field sets is there to be read at once, also with less motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(size(1280));
  await open(page);
  const read = await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".stage")!;
    const goal = stage.querySelector<HTMLElement>(".goal")!;
    getComputedStyle(goal).getPropertyValue("padding-left");
    stage.style.setProperty("--h-match", "200px");
    return getComputedStyle(goal).paddingLeft;
  });
  expect(read).toBe("200px");
});

for (const width of WIDTHS) {
  test(`one state at ${width} is one field, however it was reached`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(size(width));
    await stored(page, ["python", "sql"]);
    await open(page);
    const directly = await drawing(page);
    expect(directly.dots).toBeTruthy();

    for (const other of [width === 1440 ? 390 : 1440, width === 390 ? 1024 : 320]) {
      await page.setViewportSize(size(other));
      await landed(page);
      await page.setViewportSize(size(width));
      await expect.poll(() => drawing(page), { message: `after ${other}` }).toEqual(directly);
    }

    await page.evaluate(() => localStorage.clear());
    const again = await page.context().newPage();
    await again.emulateMedia({ reducedMotion: "reduce" });
    await again.setViewportSize(size(width));
    await stored(again, ["python"]);
    await open(again);
    await choose(again, "SQL");
    await expect(dots(again)).toHaveAttribute("data-flight", "landed");
    await again.getByRole("button", { name: "Undo" }).click();
    await landed(again);
    await choose(again, "SQL");
    await landed(again);
    await expect.poll(() => drawing(again), { message: "added, undone, added" }).toEqual(directly);
  });
}
