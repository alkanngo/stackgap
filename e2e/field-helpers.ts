import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

export const dots = (page: Page) => page.getByRole("application");
export const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
export const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
export const pill = (page: Page, slot: number) =>
  page.locator(`.field-row[data-slot="${slot}"] .field-pill`);
export const pills = (page: Page) => page.locator(".field-row .field-pill");
export const steps = (page: Page) =>
  page
    .getByRole("list", { name: "Skills that move ads over the line" })
    .getByRole("button", { name: /^Add / });
export const chips = (page: Page) =>
  page.getByRole("list", { name: "Skills counted as yours" }).locator("li[data-chip] button");
export const done = (page: Page) => page.getByTestId("done");
export const delta = (page: Page) => page.getByTestId("delta");
/** The sentence that says whose the skills are. */
export const note = (page: Page) => page.locator(".skills-note p");
export const seeAds = (page: Page) => page.getByRole("button", { name: "See which ads" });
export const search = (page: Page) => page.getByRole("combobox", { name: "Add a skill" });
export const landed = (page: Page) => expect(dots(page)).toHaveAttribute("data-flight", "landed");

/** The page with its dots drawn and the saved skills read. */
export async function open(page: Page, path = "/") {
  await page.goto(path);
  await landed(page);
}

/** The count the first step promises, read before choosing it. */
export const promised = async (page: Page, slot = 0) =>
  Number(
    await page
      .locator(`.field-row[data-slot="${slot}"] .field-pill [data-metric]`)
      .getAttribute("data-value"),
  );

/** The numbers over the groups short of the line, far to near. */
export const groups = (page: Page) =>
  page
    .locator(".group-count:visible")
    .allTextContents()
    .then((all) => all.map((text) => Number(text.replaceAll(",", ""))));

export async function startWithMine(page: Page) {
  await page.getByRole("button", { name: "Start with mine" }).click();
  await expect(chips(page)).toHaveCount(0);
  await landed(page);
}

/**
 * The dots of the pile as they are painted (in the light scheme): how many blobs of the accent its
 * box holds, and how many of its pixels are in the paler tint of those that were there before.
 */
export const painted = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
    const box = document.querySelector('[data-dots="over"]')!.getBoundingClientRect();
    const from = canvas.getBoundingClientRect();
    const scale = canvas.width / from.width;
    const { data, width, height } = canvas
      .getContext("2d")!
      .getImageData(
        Math.round((box.left - from.left) * scale) - 2,
        Math.round((box.top - from.top) * scale) - 2,
        Math.round(box.width * scale) + 4,
        Math.round(box.height * scale) + 4,
      );
    const accent = new Uint8Array(width * height);
    let tint = 0;
    for (let k = 0; k < accent.length; k++) {
      const [r, g, b, a] = [0, 1, 2, 3].map((c) => data[k * 4 + c]!) as number[];
      if (a! < 128) continue;
      if (r! > 150 && r! - g! > 40) accent[k] = 1;
      if (r! > 200 && g! > 140 && g! < 200 && b! < 180) tint++;
    }
    let blobs = 0;
    for (let k = 0; k < accent.length; k++) {
      if (!accent[k]) continue;
      blobs++;
      const open = [k];
      accent[k] = 0;
      while (open.length) {
        const at = open.pop()!;
        for (const next of [at - 1, at + 1, at - width, at + width]) {
          if (accent[next]) {
            accent[next] = 0;
            open.push(next);
          }
        }
      }
    }
    return { blobs, tint };
  });
