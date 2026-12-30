/**
 * What moves when a skill is added or taken away: the ads that cross the line fly almost level over it,
 * each block short of the line stays or slides as one, gaining and losing dots one by one, and
 * every number is that of the dots drawn, at every frame looked at. A block's words go with its
 * dots: no dot of a block is ever behind them.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asked, landed, open, startWithMine, embedded } from "./field-helpers";

const BLOCKS = ["one", "two", "more"] as const;

interface Sample {
  dots: { x: number; y: number; group: number; ad: number; r: number }[];
  offsets: { x: number; y: number }[];
  down: number[];
  lineX: number;
  lineY?: number;
  step: number;
  /** The words over the blocks, from the top left of the canvas. */
  words: { left: number; top: number; right: number; bottom: number }[];
  total: number;
  heads: number[];
}

/** Draws of the dots and the numbers beside them, about every 50ms from now on. */
const record = (page: Page) =>
  page.evaluate((blocks) => {
    const canvas = document.querySelector("[data-field] canvas") as HTMLCanvasElement & {
      drawn: () => Omit<Sample, "total" | "heads" | "words">;
    };
    const read = (): Sample => {
      // a group without an ad has no head
      const number = (e: Element | null) => Number(e?.textContent!.replace(/\D/g, "") ?? 0);
      const head = (key: string) =>
        number(
          [...document.querySelectorAll(`.group-label[data-group="${key}"] .group-count`)].find(
            (e) => e.checkVisibility(),
          ) ?? null,
        );
      const origin = canvas.getBoundingClientRect();
      const words = [...document.querySelectorAll(".group-count, .group-words > span")]
        .filter((e) => e.closest(".group-label[data-group]") && e.checkVisibility())
        .flatMap((e) => [...e.getClientRects()])
        .map((r) => ({
          left: r.left - origin.left,
          top: r.top - origin.top,
          right: r.right - origin.left,
          bottom: r.bottom - origin.top,
        }));
      return {
        ...canvas.drawn(),
        words,
        total: number(document.querySelector('main p [data-metric="stack.over"]')),
        heads: blocks.map(head),
      };
    };
    const w = window as unknown as { samples: Sample[]; stop: boolean };
    w.samples = [read()];
    w.stop = false;
    let last = performance.now();
    // the page writes its numbers in a task that the frame's drawing posts: a message posted after
    // that one is answered after it, so dots and numbers are read as they stand together
    const later = new MessageChannel();
    later.port1.onmessage = () => {
      if (w.stop) return;
      if (performance.now() - last >= 50) {
        last = performance.now();
        w.samples.push(read());
      }
      requestAnimationFrame(look);
    };
    const look = () => setTimeout(() => later.port2.postMessage(null));
    requestAnimationFrame(look);
  }, BLOCKS);

/**
 * The samples, brought over as one string: they hold hundreds of thousands of dots, which take
 * many seconds to pass value by value.
 */
const samplesOf = async (page: Page) =>
  JSON.parse(
    await page.evaluate(() => {
      const w = window as unknown as { samples: Sample[]; stop: boolean };
      w.stop = true;
      return JSON.stringify(w.samples);
    }),
  ) as Sample[];

/** Half a pixel and a little: places are laid on the device's grid. */
const at = (x: number, y: number) => `${Math.round(x / 1.5)} ${Math.round(y / 1.5)}`;
/** A place and those next to it, so that rounding never tells two apart. */
const around = (x: number, y: number) =>
  [-0.75, 0, 0.75].flatMap((dx) => [-0.75, 0, 0.75].map((dy) => at(x + dx, y + dy)));

/** Holds every sample against where the dots started and where they ended. */
function faults(samples: Sample[], phone: boolean) {
  const first = samples[0]!;
  const last = samples.at(-1)!;
  const found: string[] = [];

  // the matches' number is that of the dots drawn at every sample. A group's is at the start and
  // the end, and between them goes straight from the one to the other: it never dips under both
  for (const [k, key] of BLOCKS.entries()) {
    const [from, to] = [first.heads[k]!, last.heads[k]!];
    for (const [n, s] of samples.entries()) {
      const before = n ? samples[n - 1]!.heads[k]! : from;
      const said = s.heads[k]!;
      if ((said - before) * (to - from) < 0 || (said - from) * (said - to) > 0)
        found.push(`sample ${n}: ${said} ${key}, on the way from ${from} to ${to}`);
    }
    for (const s of [first, last]) {
      const drawn = s.dots.filter((d) => d.group === k).length;
      if (s.heads[k] !== drawn) found.push(`${s.heads[k]} ${key}, ${drawn} drawn`);
    }
  }
  for (const [n, s] of samples.entries()) {
    const drawn = (group: number) => s.dots.filter((d) => d.group === group).length;
    if (s.total !== drawn(-1)) found.push(`sample ${n}: ${s.total} said, ${drawn(-1)} matches`);
  }

  // the number is that of the dots seen to be past the line, and no dot of a block is behind words
  for (const [n, s] of samples.entries()) {
    // wholly past it: none of the dot left on the near side
    const past = s.dots.filter((d) => (phone ? s.lineY! - d.y : d.x - s.lineX) >= d.r).length;
    if (s.total !== past) found.push(`sample ${n}: ${s.total} said, ${past} seen past the line`);
    const hidden = s.dots.filter(
      (d) =>
        d.group >= 0 &&
        s.words.some((w) => d.x > w.left && d.x < w.right && d.y > w.top && d.y < w.bottom),
    ).length;
    if (hidden) found.push(`sample ${n}: ${hidden} dots of a block behind its words`);
    // wide: the blocks stand side by side from one top, and no dot of theirs stands over it
    if (!phone) {
      const top = Math.min(...[first, last].flatMap((e) => e.dots.map((d) => d.y)));
      const above = s.dots.filter((d) => d.group >= 0 && d.y < top - 0.75).length;
      if (above) found.push(`sample ${n}: ${above} dots above their block`);
    }
  }

  // dots on their way keep their order along the line, or on a phone across it: no two paths cross.
  // (They cannot all fly level: rings are packed against the line, whatever rows the matches take.)
  const paths = new Map<number, number[]>();
  for (const s of samples) {
    for (const d of s.dots) {
      if (d.ad >= 0) paths.set(d.ad, [...(paths.get(d.ad) ?? []), phone ? d.x : d.y]);
    }
  }
  const ends = [...paths].map(([ad, along]) => ({ ad, from: along[0]!, to: along.at(-1)! }));
  for (const [n, a] of ends.entries()) {
    for (const b of ends.slice(n + 1)) {
      const [before, after] = [a.from - b.from, a.to - b.to];
      if (before * after < 0 && Math.min(Math.abs(before), Math.abs(after)) > 1)
        found.push(`ads ${a.ad} and ${b.ad} cross on their way`);
    }
  }

  // every other dot stands at a place of its block, but for the one slide of the whole block
  for (const [k, key] of BLOCKS.entries()) {
    // where the dots stood and stand, and where those of before are once the block has slid
    const slideOf = (s: Sample) => ({ x: s.offsets[k]!.x, y: s.offsets[k]!.y - s.down[k]! });
    const far = samples.reduce(
      (most, s) => {
        const slide = slideOf(s);
        return Math.hypot(slide.x, slide.y) > Math.hypot(most.x, most.y) ? slide : most;
      },
      { x: 0, y: 0 },
    );
    const here = (s: Sample) => s.dots.filter((d) => d.group === k);
    const places = new Set([
      ...[first, last].flatMap((s) => here(s).flatMap((d) => around(d.x, d.y))),
      ...here(first).flatMap((d) => around(d.x - far.x, d.y - far.y)),
    ]);
    for (const [n, s] of samples.entries()) {
      // on a phone a block also goes down under the line, or the block above, when it comes down
      const slide = s.offsets[k]!;
      const astray = s.dots.filter(
        (d) => d.group === k && !places.has(at(d.x - slide.x, d.y - slide.y)),
      );
      if (astray.length) {
        found.push(`sample ${n}: ${astray.length} of ${key} off their places`);
        break;
      }
    }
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
  expect(faults(samples, page.viewportSize()!.width < 1024)).toEqual([]);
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
  test(`the crossing is level, blocks move as one, and the numbers count the dots, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await embedded(page);
    await open(page);
    await move(page, () => page.locator(".field-row .field-pill").first().click());
    await page.waitForTimeout(600);
    await move(page, () => page.getByRole("button", { name: "Undo", exact: true }).click());
    await move(page, () => page.getByRole("button", { name: "Remove Python" }).click());
  });

  test(`from no skills the crossing is level and the numbers count the dots, at ${width}`, async ({
    page,
  }) => {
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
