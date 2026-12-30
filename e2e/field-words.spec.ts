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
