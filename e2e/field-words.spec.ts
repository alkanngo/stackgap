import { fieldModel, closestAds } from "../src/field/summary";
import type { FieldPayload } from "../src/contract";
import { expect, test } from "./fixtures";
import { open } from "./field-helpers";
import { setStack, wordFaults } from "./words";

/** The skills whose closest ads say the most: the longest rows the panel has to hold. */
const longest = (payload: FieldPayload, most: number) =>
  payload.skills
    .map(({ slug }) => {
      const length = closestAds(payload, fieldModel(payload, [slug]), 3).reduce(
        (sum, { ad, missing }) =>
          sum +
          payload.titles[ad]!.length +
          payload.companies[ad]!.length +
          missing.reduce((names, skill) => names + payload.skills[skill]!.name.length, 0),
        0,
      );
      return { slug, length };
    })
    .sort((a, b) => b.length - a.length)
    .slice(0, most)
    .map(({ slug }) => slug);

for (const width of [390, 1024, 1280, 1440, 1920]) {
  test(`no words on each other with the longest lists, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const payload = (await (await page.request.get("/api/field")).json()) as FieldPayload;
    const found: string[] = [];
    for (const slug of ["cobol", "adobe-creative-cloud", ...longest(payload, 12)]) {
      await setStack(page, [slug]);
      found.push(...(await wordFaults(page)).map((fault) => `${slug}: ${fault}`));
    }
    expect(found).toEqual([]);
  });
}

test("a moment after a step, the matches are all one size, on their grid", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // the pointer stays on the card it clicked
  await page.locator('.field-row[data-slot="0"] .field-pill').click();
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-field]")).toHaveAttribute("data-flight", "landed");
  const piled = await page.locator("[data-field] canvas").evaluate((canvas) => {
    const { dots } = (
      canvas as HTMLCanvasElement & {
        drawn: () => { dots: { x: number; y: number; r: number; group: number }[] };
      }
    ).drawn();
    const over = dots.filter((dot) => dot.group === -1);
    const places = (of: number[]) => [...new Set(of.map((v) => Math.round(v * 10) / 10))];
    const gaps = (of: number[]) =>
      places(of)
        .sort((a, b) => a - b)
        .flatMap((v, i, all) => (i ? [Math.round(v - all[i - 1]!)] : []));
    return {
      sizes: new Set(over.map((dot) => dot.r)).size,
      steps: new Set([...gaps(over.map((dot) => dot.x)), ...gaps(over.map((dot) => dot.y))]).size,
    };
  });
  expect(piled).toEqual({ sizes: 1, steps: 1 });
});
