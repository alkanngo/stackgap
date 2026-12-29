/**
 * What moves when a skill is added or taken away: only the ads that change group, and the few that
 * fill the holes they leave. The rest stand still, or slide with their whole block.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asked, landed, open, startWithMine } from "./field-helpers";

interface Sample {
  x: number[];
  y: number[];
  group: number[];
  lineX: number;
  total: number;
  heads: number[];
}

/** Draws of the dots and the numbers beside them, about every 50ms from now on. */
const record = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("[data-field] canvas") as HTMLCanvasElement & {
      snapshot: () => Omit<Sample, "total" | "heads">;
    };
    const read = (): Sample => {
      const number = (e: Element | null) => Number(e!.textContent!.replace(/\D/g, ""));
      const list = [...document.querySelectorAll(".group-labels")].find(
        (e) => getComputedStyle(e).display !== "none",
      )!;
      return {
        ...canvas.snapshot(),
        total: number(document.querySelector('main p [data-metric="stack.over"]')),
        // those without a score are in no number beside the line
        heads: [
          ...list.querySelectorAll('.group-label:not([data-group="unscored"]) .group-count'),
        ].map(number),
      };
    };
    const w = window as unknown as { samples: Sample[]; stop: boolean };
    w.samples = [read()];
    w.stop = false;
    let last = performance.now();
    const look = () => {
      // after the frame's drawing, and after the page has followed it
      setTimeout(() => {
        if (w.stop) return;
        if (performance.now() - last >= 50) {
          last = performance.now();
          w.samples.push(read());
        }
        requestAnimationFrame(look);
      });
    };
    requestAnimationFrame(look);
  });

const samplesOf = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { samples: Sample[]; stop: boolean };
    w.stop = true;
    return w.samples;
  });

/** Half a pixel and a little: places are laid on the device's grid. */
const NEAR = 0.75;
const same = (a: number, b: number) => Math.abs(a - b) <= NEAR;

/** Holds every sample against where the dots started and where they ended. */
function faults(samples: Sample[]) {
  const first = samples[0]!;
  const last = samples.at(-1)!;
  const found: string[] = [];
  const ads = first.x.map((_, i) => i).filter((i) => first.x[i]! >= 0 && last.x[i]! >= 0);
  const movers = ads.filter((i) => first.group[i] !== last.group[i]);

  for (const group of new Set(ads.map((i) => last.group[i]!))) {
    const stayers = ads.filter((i) => first.group[i] === group && last.group[i] === group);
    if (!stayers.length) continue;
    // the block's own slide: what most of its dots do
    const slides = new Map<string, number>();
    const slide = (i: number) =>
      `${Math.round(last.x[i]! - first.x[i]!)} ${Math.round(last.y[i]! - first.y[i]!)}`;
    for (const i of stayers) slides.set(slide(i), (slides.get(slide(i)) ?? 0) + 1);
    const common = [...slides].sort((a, b) => b[1] - a[1])[0]![0];
    const rigid = stayers.filter((i) => slide(i) === common);
    const holes = movers.filter((i) => first.group[i] === group).length;
    const alone = stayers.length - rigid.length;
    if (alone > holes) found.push(`group ${group}: ${alone} move alone for ${holes} holes`);
    // and on the way they stay one block, never sheared
    for (const [at, s] of samples.entries()) {
      const dx = s.x[rigid[0]!]! - first.x[rigid[0]!]!;
      const dy = s.y[rigid[0]!]! - first.y[rigid[0]!]!;
      const torn = rigid.filter(
        (i) => !same(s.x[i]! - first.x[i]!, dx) || !same(s.y[i]! - first.y[i]!, dy),
      );
      if (torn.length) {
        found.push(`group ${group}: ${torn.length} of ${rigid.length} torn off at sample ${at}`);
        break;
      }
    }
  }

  // the numbers are those of the dots on each side, at every sample
  // those without a score lie apart, and are in no number
  const scored = ads.filter((i) => last.group[i] !== -2);
  for (const [at, s] of samples.entries()) {
    // one on its way, or waiting to cross, is counted on neither side
    const standing = scored.filter((i) => s.group[i] !== -3);
    // a dot astride the line may be counted on either side: no dot is wider than twice ten
    const beyond = standing.filter((i) => s.x[i]! >= s.lineX + 10).length;
    const touching = standing.filter((i) => s.x[i]! > s.lineX - 10).length;
    if (s.total < beyond || s.total > touching) {
      found.push(`sample ${at}: ${s.total} said, ${beyond} to ${touching} drawn over the line`);
    }
    const sum = s.total + s.heads.reduce((a, b) => a + b, 0);
    if (sum !== standing.length)
      found.push(`sample ${at}: the numbers add to ${sum}, the dots to ${standing.length}`);
  }
  return found.slice(0, 6);
}

/** Does `act`, and holds what is drawn and said from then until after the landing. */
async function move(page: Page, act: () => Promise<unknown>) {
  await record(page);
  await act();
  await landed(page);
  await page.waitForTimeout(500);
  const samples = await samplesOf(page);
  expect(samples.length).toBeGreaterThan(8);
  expect(faults(samples)).toEqual([]);
  // nothing changes after the end
  const end = samples.at(-1)!;
  expect(samples.at(-4)).toEqual(end);
  expect(end).not.toEqual(samples[0]);
  return samples;
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`only the ads that change group move, and the numbers count with them, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await move(page, () => page.locator(".field-row .field-pill").first().click());
    await page.waitForTimeout(600);
    await move(page, () => page.getByRole("button", { name: "Undo", exact: true }).click());
    await move(page, () => page.getByRole("button", { name: "Remove Python" }).click());
  });

  test(`from no skills only the ads that change group move, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await startWithMine(page);
    await landed(page);
    await move(page, () => asked(page).first().click());
    // the first matches of all: the list of ads comes with them, and moves no dot after the landing
    await page.waitForTimeout(600);
    const first = page.locator(".field-row .field-pill").filter({ hasText: /\d more ads?/ });
    await move(page, () => first.first().click());
  });
}
