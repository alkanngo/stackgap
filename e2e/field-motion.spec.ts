import type { Locator } from "@playwright/test";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  nearBox,
  chips,
  count,
  delta,
  done,
  dots,
  landed,
  open,
  over,
  painted,
  pileBox,
  pill,
  promised,
  search,
  adding,
  asked,
  startWithMine,
  whose,
  seeAds,
  steps as rows,
  pills,
  short,
  embedded,
  brought,
  dataStack,
  expectMoved,
} from "./field-helpers";
import { blockWebFont, freshPage, wideFallback } from "./pages";

const fresh = (page: Page) =>
  page.getByRole("list", { name: "Best matches" }).getByText("new", { exact: true });
const gain = (page: Page) => promised(page);

/** Clicks a row and reads, frame by frame, what is on screen until the dots land. */
const watchRow = (page: Page, slot: number) =>
  page.evaluate(
    (slot) =>
      new Promise<{ opacity: number; kept: number; totals: string[]; ms: number }>((done) => {
        const field = document.querySelector('[role="application"]') as HTMLElement;
        const total = document.querySelector('main p [data-metric="stack.over"]')!;
        const totals = new Set<string>();
        let opacity = 1;
        let kept = 0;
        // only a new match may fade in: those that were there stay as they are
        const there = new Set(
          [...document.querySelectorAll('[aria-label="Best matches"] li')].map(
            (li) => (li as HTMLElement).dataset.key,
          ),
        );
        const started = performance.now();
        const frame = () => {
          for (const item of document.querySelectorAll('[aria-label="Best matches"] li')) {
            if (!there.has((item as HTMLElement).dataset.key)) continue;
            kept++;
            let seen = 1;
            for (let e: Element | null = item; e; e = e.parentElement) {
              seen *= Number(getComputedStyle(e).opacity);
            }
            opacity = Math.min(opacity, seen);
          }
          totals.add(total.textContent!);
          const ms = performance.now() - started;
          if (ms > 1200 && field.dataset.flight === "landed") {
            done({ opacity, kept, totals: [...totals], ms });
          } else requestAnimationFrame(frame);
        };
        document.querySelectorAll<HTMLButtonElement>(".field-pill")[slot]!.click();
        requestAnimationFrame(frame);
      }),
    slot,
  );

test("the crossing: dots land, totals count along, the difference stays, the list never fades", async ({
  page,
}) => {
  await open(page);
  const before = await count(page);
  // the third step: the example's three best matches stay, what it adds names fewer skills
  const added = await promised(page, 2);
  await expect(done(page)).toHaveCount(0);

  const seen = await watchRow(page, 2);
  expect(seen.kept).toBeGreaterThan(0);
  expect(seen.opacity).toBe(1);
  // counted up with the landing dots, not switched in one step
  expect(seen.totals.length).toBeGreaterThan(2);
  const came = await expectMoved(page, before, added);
  await expect(over(page)).toHaveText((before + came).toLocaleString("en-US"));
  // beside the total, with what it came from
  const n = came.toLocaleString("en-US");
  await expect(done(page)).toHaveText(new RegExp(`^\\+${n} from .+`));
  // and backwards
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  await expect(done(page)).toHaveText(new RegExp(`^−${n} without .+`));
  await expect(over(page)).toHaveText(before.toLocaleString("en-US"));
  await expect(fresh(page)).toHaveCount(0);

  // a match that is new and among the best says so: all are new where none matched before
  await startWithMine(page);
  await asked(page).first().click();
  await landed(page);
  // the row is ranked anew, and takes a press once it has stood there a moment
  await page.waitForTimeout(600);
  // one skill, or two together where one alone moves no ad of four skills
  await page
    .locator(".field-row button.field-pill")
    .filter({ hasText: /\d more ads?/ })
    .first()
    .click();
  await landed(page);
  await expect(fresh(page).first()).toBeVisible();
});

test("the first skill turns the most asked for into what moves ads, on a phone with no hole", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const matches = page.getByRole("list", { name: "Best matches" });
  const share = page.getByRole("button", { name: "Share this result" });
  await expect(share).toBeVisible();
  await startWithMine(page);
  await landed(page);
  await expect(asked(page)).toHaveCount(10);
  for (const gone of [matches, share]) {
    await expect(gone).toBeHidden();
  }
  // the row under the field is gone: the way in stands over it, under the headline
  await expect(rows(page)).toHaveCount(0);

  const taken = (await asked(page).first().locator("span").first().textContent())!.slice(4);
  await asked(page).first().click();
  await landed(page);
  await expect(page.getByRole("heading", { name: /^Learn one more/ })).toBeVisible();
  // by what each moves now, and none that would bring nothing
  await expect(rows(page).filter({ hasText: taken })).toHaveCount(0);
  await expect(rows(page).first()).toContainText(/\d/);
  await expect(rows(page).filter({ hasText: "none on its own" })).toHaveCount(0);

  // the row is ranked anew, and takes a press once it has stood there a moment
  await page.waitForTimeout(600);
  await rows(page).first().click();
  await landed(page);
  await expect(rows(page).filter({ hasText: "none on its own" })).toHaveCount(0);
  await expect(matches).toBeVisible();
  await expect(share).toBeVisible();
});

test("until something matches, the column past the line says what would", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await startWithMine(page);
  await landed(page);
  await expect(starterTitle(page)).toBeVisible();
  await search(page).fill("React");
  await page.getByRole("option", { name: /^React(?! Native)/ }).click();
  await landed(page);
  await expect(page.locator(".none-title")).toHaveText("No match yet");
  // the step that brings the first is named beside its rings
  await expect(page.getByTestId("preview")).toHaveText(/^[1-9][\d,]* more if you learn \S/);
  // and nothing at all stands past the line: not a dot, not a ring
  await expect.poll(() => painted(page)).toMatchObject({ blobs: 0, rings: 0 });
  await expect(page.locator(".none-near")).toHaveText(/^[\d,]+ ads? (is|are) 1 skill away$/);
  // the nought is for a screen reader: nothing big says it
  await expect(page.locator(".reach-total")).toHaveCount(0);
  const closest = page.getByRole("list", { name: "Closest ads" });
  await expect(closest.getByRole("link")).toHaveCount(3);
  // right under the words and the rings they tell of, and each with its count
  const box = async (part: string) => (await page.locator(part).boundingBox())!;
  const title = await box(".none-title");
  const near = await box(".none-near");
  const few = await box(".few");
  const list = await box(".result");
  // one column of words with no hole: the heading, what is near, what to do
  expect(near.y - (title.y + title.height)).toBeLessThan(8);
  expect(list.y - (few.y + few.height)).toBeLessThan(32);
  // one next action: the steps under the field, and no second row of buttons here
  await expect(page.locator(".few button")).toHaveCount(0);
  await expect(closest.getByRole("link").filter({ hasText: /\d of \d+ skills/ })).toHaveCount(3);
  // the field to add in follows the last chip
  const [chip, field] = await Promise.all(
    [chips(page).last(), search(page)].map(async (part) => (await part.boundingBox())!),
  );
  expect(field!.x - (chip!.x + chip!.width)).toBeLessThan(32);
  for (const ad of await closest.getByRole("link").all()) {
    await expect(ad).toContainText(/Missing \S/);
    await expect(ad).toContainText(/\d+%/);
  }
});

test.describe("by touch", () => {
  test.use({ hasTouch: true });

  test("once the dots are in, the next steps are ranked anew, without the skill taken", async ({
    page,
  }) => {
    await open(page);
    const taken = (await rows(page).first().locator(".next-name").textContent())!;
    await rows(page).first().tap();
    await landed(page);
    await expect(rows(page).filter({ hasText: taken })).toHaveCount(0);
    const counts = () =>
      page
        .locator('.field-row [data-metric="stack.moved"]')
        .evaluateAll((all) => all.map((e) => Number(e.getAttribute("data-value"))));
    const shown = await counts();
    expect(shown).toEqual([...shown].sort((a, b) => b - a));
    // the same as the page says when it is loaded with that stack, around the slot taken
    await page.reload();
    await landed(page);
    expect((await counts()).slice(0, shown.length)).toEqual(shown);
  });
});

test("every number changes with the dots: the total, the link to all and the matches by name", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // every state of the three, as often as the page changes
  await page.evaluate(() => {
    const seen: { total: string; all: string; names: string }[] = [];
    (window as unknown as { seen: typeof seen }).seen = seen;
    const text = (selector: string) => document.querySelector(selector)?.textContent ?? "";
    new MutationObserver(() =>
      seen.push({
        total: text(".reach-total [data-metric]"),
        all: text(".result-actions [data-number-source=stack]"),
        names: text('.result [aria-label="Best matches"]'),
      }),
    ).observe(document.querySelector("main")!, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  const before = await page.locator('.result [aria-label="Best matches"]').textContent();
  await rows(page).first().click();
  await landed(page);
  await expect(done(page)).toBeVisible();
  const seen = await page.evaluate(
    () => (window as unknown as { seen: { total: string; all: string; names: string }[] }).seen,
  );
  const total = seen.at(-1)!.total;
  expect(seen.length).toBeGreaterThan(2);
  for (const state of seen) expect(state.all).toBe(state.total);
  // the matches are named anew once, at the start, while the total still counts up
  const names = [before, ...seen.map((state) => state.names)];
  expect(names.filter((name, i) => i > 0 && name !== names[i - 1])).toHaveLength(1);
  expect(seen.find((state) => state.names !== before)!.total).not.toBe(total);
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
  const now = await count(page);
  expect(await dots(page).getAttribute("data-flight")).toBe("landed");
  const said = await delta(page).textContent();
  const came = await expectMoved(page, before, added);
  expect(now).toBe(before + came);
  expect(said).toBe(`+${came.toLocaleString("en-US")}`);
});

test("the sentence says what a dot is, how many there are, from where and when", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator(".field-lede")).toHaveText(
    /^Each dot is one of [\d,]+ live tech job ads from around the world, \d+ \w+ \d{4}\. Point at a dot to read its ad\.$/,
    { useInnerText: true },
  );
  // under the field: only what the sentence above does not say
  const from = page.locator(".field-source");
  await expect(from).toHaveText(
    /^From Platsbanken \([\d,]+\), Greenhouse \([\d,]+\), Ashby \([\d,]+\), Lever \([\d,]+\)\. Ads from company boards we chose and Sweden’s public job site, not every ad there is\.$/,
  );
  const value = (part: string, id: string) =>
    page.locator(`${part} [data-metric="${id}"]`).getAttribute("data-value").then(Number);
  const [all, ...sources] = await Promise.all([
    value(".field-lede", "ads.live"),
    ...["platsbanken", "greenhouse", "ashby", "lever"].map((source) =>
      value(".field-source", `ads.live.${source}`),
    ),
  ]);
  expect(sources.reduce((sum, n) => sum + n)).toBe(all);
});

test("keyboard focus rings the whole field, and the note keeps off the totals", async ({
  page,
}) => {
  await open(page);
  await dots(page).focus();
  await page.keyboard.press("Home");
  await expect(dots(page)).toHaveCSS("outline-style", "none");
  const ring = () =>
    page.locator(".stage").evaluate((stage) => getComputedStyle(stage, "::after").borderTopWidth);
  expect(await ring()).toBe("3px");
  const note = (await page.getByTestId("dot-note").boundingBox())!;
  const total = (await over(page).boundingBox())!;
  const air = Math.max(
    total.x - (note.x + note.width),
    note.x - (total.x + total.width),
    total.y - (note.y + note.height),
    note.y - (total.y + total.height),
  );
  expect(air).toBeGreaterThanOrEqual(0);
});

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [390, 844],
] as const) {
  test(`with no skills, one panel holds the way in: a box and the ten most asked, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await startWithMine(page);
    await expect(starterTitle(page)).toBeVisible();
    // one box to type in, large, and it has the focus
    await expect(search(page)).toHaveCount(1);
    await expect(search(page)).toBeFocused();
    expect((await search(page).boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await expect(asked(page)).toHaveCount(10);
    await expect(page.locator('.starter-list [data-metric="skill.ads"]')).toHaveCount(10);
    for (const skill of await asked(page).all()) {
      expect((await skill.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(rows(page)).toHaveCount(0);
    // from the width of the line beside the dots, on a phone before them
    // (a phone has no line to say this of yet: the groups themselves stand under the panel)
    const panel = (await page.locator(".starter").boundingBox())!;
    const line = (await (
      width >= 1024 ? page.locator("[data-line]") : short(page).first()
    ).boundingBox())!;
    if (width >= 1024) expect(panel.x).toBeGreaterThanOrEqual(line.x + line.width);
    else expect(panel.y + panel.height).toBeLessThanOrEqual(line.y);

    const name = (await asked(page).first().locator("span").first().textContent())!.slice(4);
    await asked(page).first().click();
    await expect(chips(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Learn one more/ })).toBeVisible();
  });
}

/*
 * The crossing: the field fades once to its new picture, the dots of the skill standing together at
 * the line in the accent; then they stream over it, and each that lands adds one to the total. The
 * heads count the new picture from the start: none of those waiting is one skill away.
 */
type Sample = { crossed: number; total: number; heads: number; lit: number };

/** Presses `button` and reads the page at every change of what has crossed, until it has landed. */
const watch = (page: Page, button: string) =>
  page.evaluate(
    (selector) =>
      new Promise<{ start: Sample; samples: Sample[]; end: Sample }>((finish) => {
        const field = document.querySelector<HTMLElement>('[role="application"]')!;
        const canvas = field.querySelector("canvas")!;
        const number = (element: Element) => Number(element.textContent!.replaceAll(",", ""));
        const read = (): Sample => {
          // the heads of the groups short of the line
          const heads = [...document.querySelectorAll(".group-label .group-count")]
            .filter((head) => head.checkVisibility())
            .reduce((sum, head) => sum + number(head), 0);
          const line = document.querySelector("[data-line]")!.getBoundingClientRect();
          const mass = document.querySelector('[data-dots="mass"]')!.getBoundingClientRect();
          const from = canvas.getBoundingClientRect();
          const scale = canvas.width / from.width;
          const { data } = canvas
            .getContext("2d")!
            .getImageData(
              (mass.left - from.left) * scale,
              (mass.top - from.top) * scale,
              (line.right - mass.left - 4) * scale,
              mass.height * scale,
            );
          let lit = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3]! > 128 && data[i]! > 150 && data[i]! - data[i + 1]! > 60) lit++;
          }
          const total = number(document.querySelector('main p [data-metric="stack.over"]')!);
          return { crossed: Number(canvas.dataset.crossed ?? 0), total, heads, lit };
        };
        const start = read();
        delete canvas.dataset.crossed;
        const samples: Sample[] = [];
        const seen = new MutationObserver(() => {
          if (canvas.dataset.crossed !== undefined) samples.push(read());
        });
        seen.observe(canvas, { attributeFilter: ["data-crossed"] });
        let flown = false;
        const look = () => {
          flown ||= field.dataset.flight === "flying";
          if (flown && field.dataset.flight === "landed") {
            seen.disconnect();
            // the mass has then to close up behind them
            setTimeout(() => finish({ start, samples, end: read() }), 800);
          } else requestAnimationFrame(look);
        };
        document.querySelector<HTMLButtonElement>(selector)!.click();
        requestAnimationFrame(look);
      }),
    button,
  );

test("the numbers move with the dots: one for each that passes the line, either way", async ({
  page,
}) => {
  await dataStack(page);
  await open(page);
  const before = await count(page);
  const added = await gain(page);

  // those on offer are rings where they are: no dot short of the line is filled with the accent
  expect((await painted(page, nearBox)).blobs).toBe(0);
  const there = await watch(page, ".field-pill");
  expect(there.start.total).toBe(before);
  // every newly matched ad crosses: those the offer counted, and those naming fewer skills
  const moved = await brought(page, 1);
  expect(moved.full).toBe(added);
  const all = added + moved.thin;
  for (const at of there.samples) {
    expect(at.total).toBe(before + at.crossed);
    // the heads count the dots: one leaves its group before it is over the line
    // (each head against its own dots, frame by frame, is held in field-movement)
  }
  // short of the line the accent is that of those waiting, which fill, and none is left filled there
  expect(there.start.lit).toBeGreaterThan(0);
  expect(there.samples.some((at) => at.lit > there.start.lit && at.crossed < added)).toBe(true);
  // a stream: many stages, never going back
  const stages = there.samples.map((f) => f.crossed);
  expect(new Set(stages).size).toBeGreaterThan(5);
  expect(stages).toEqual([...stages].sort((a, b) => a - b));
  expect(there.end.total).toBe(before + all);
  expect(there.end.heads).toBe(there.start.heads - all);
  expect((await painted(page, nearBox)).blobs).toBe(0);

  const back = await watch(page, ".skills-history > button");
  for (const at of back.samples) {
    expect(at.total).toBe(before + all - at.crossed);
    // over the line a dot gives up the accent: on the way none short of it has any
    if (at.crossed < all) expect(at.lit).toBe(0);
  }
  expect(new Set(back.samples.map((f) => f.crossed)).size).toBeGreaterThan(5);
  expect(back.end.total).toBe(before);
  expect(back.end.heads).toBe(there.start.heads);
  // landed, they are rings again, and nothing but rings
  expect(back.end.lit).toBeGreaterThan(0);
  expect((await painted(page, nearBox)).blobs).toBe(0);
});

test("newcomers fill the rings that promised them, and are named until the next change", async ({
  page,
}) => {
  await open(page);
  const before = await count(page);
  const added = await gain(page);
  // the rings stand short of the line, with the ads that are a skill away; past it only matches
  const rings = async () => (await painted(page, nearBox)).rings;
  await expect.poll(rings).toBe(added);
  await expect.poll(() => painted(page)).toMatchObject({ blobs: before, rings: 0 });
  await rows(page).first().click();
  await landed(page);
  const all = await expectMoved(page, before, added);
  await expect(done(page)).toHaveText(new RegExp(`^\\+${all} from `));
  // every match one filled dot
  await expect.poll(async () => (await painted(page)).blobs).toBe(before + all);
  // the next change takes the name away; a loss is words alone
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await landed(page);
  await expect(done(page)).toContainText("without");
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  await expect.poll(async () => (await painted(page)).blobs).toBe(before);
  await expect.poll(rings).toBe(added);
  expect((await painted(page)).rings).toBe(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await landed(page);
  await expect(done(page)).toContainText("from");
  await expect.poll(async () => (await painted(page)).blobs).toBe(before + all);
});

test("a loss is said together with the total it leaves", async ({ page }) => {
  await open(page);
  const before = await count(page);
  await rows(page).first().click();
  await landed(page);
  // every state of the two, as the page is written
  await page.evaluate(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = [] as string[]);
    new MutationObserver(() => {
      const total = document.querySelector('.goal [data-metric="stack.over"]')!.textContent;
      seen.push(`${total}|${document.querySelector(".goal-delta")!.textContent}`);
    }).observe(document.querySelector(".goal")!, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await landed(page);
  // the field is marked landed a moment before the words of the landing are written: wait for them
  await expect(done(page)).toContainText("without");
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  for (const state of seen.filter((s) => s.includes("without")))
    expect(state.split("|")[0]).toBe(String(before));
  expect(seen.at(-1)).toContain("without");
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`a step taken leaves four offers in the same four places, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const names = () => page.locator(".field-row .next-name").allTextContents();
    const places = () =>
      page.locator(".field-row").evaluateAll((all) =>
        all.map((slot) => {
          const { left, top, width } = slot.getBoundingClientRect();
          // the row that scrolls on a phone is as wide as its words
          return innerWidth < 1024 ? [Math.round(top)] : [left, top, width].map(Math.round);
        }),
      );
    const before = await names();
    const total = await count(page);
    const held = await places();
    await pill(page, 1).click();
    await landed(page);
    await expect(delta(page)).toBeVisible();
    // the skill taken is no offer any more, and nothing but offers stands in the row
    expect(await names()).not.toContain(before[1]);
    await expect(page.locator(".field-row button.field-pill")).toHaveCount(4);
    await expect(pills(page).filter({ hasText: /added/ })).toHaveCount(0);
    expect(await places()).toEqual(held);
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await landed(page);
    await expect(over(page)).toHaveAttribute("data-value", String(total));
    expect(await names()).toEqual(before);
    expect(await places()).toEqual(held);
  });
}

test("the rings are of the step pointed at, only once the pointer has moved", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const preview = page.getByTestId("preview");
  const before = await count(page);
  /** What the words beside the rings have to say of the step in `slot`. */
  const of = async (slot: number) => {
    const name = (await pill(page, slot).locator(".next-name").textContent())!.trim();
    const ads = await promised(page, slot);
    return `${ads} more if you learn ${name}`;
  };
  const best = await of(0);
  const second = await of(1);
  await expect(preview).toHaveText(best);
  await pill(page, 1).hover();
  await expect(preview).toHaveText(second);
  // one mark of the offer, on the step pointed at
  await expect(pill(page, 1)).toHaveAttribute("data-ringed");
  await expect(page.locator("[data-ringed]")).toHaveCount(1);
  // beside the total, never over it, and the total as it was
  const [said, total] = await Promise.all([preview.boundingBox(), over(page).boundingBox()]);
  const apart =
    said!.y >= total!.y + total!.height ||
    said!.y + said!.height <= total!.y ||
    said!.x >= total!.x + total!.width ||
    said!.x + said!.width <= total!.x;
  expect(apart).toBe(true);
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  await page.mouse.move(0, 0);
  await expect(preview).toHaveText(best);

  // the click ends it, and the pointer resting where it clicked asks nothing
  await pill(page, 0).click();
  await landed(page);
  // the best now on offer stands first
  const next = await of(0);
  await expect(preview).toHaveText(next);
  await page.waitForTimeout(700);
  await expect(preview).toHaveText(next);
  const box = (await pill(page, 2).boundingBox())!;
  const third = await of(2);
  await page.mouse.move(box.x + 20, box.y + 20);
  await expect(preview).toHaveText(third);
  await page.mouse.move(0, 0);
  await expect(preview).toHaveText(next);

  // the keyboard asks too
  await page.getByRole("button", { name: "Reset" }).focus();
  // the next stop after the tools is the first step, and then the one after it
  await page.keyboard.press("Tab");
  await expect(pill(page, 0)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(preview).toHaveText(await of(1));
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the whole tool is on one screen at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const part of await firstScreen(page)) await expect(part).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(
        // a phone's matches by name run on below the steps
        () =>
          document.querySelector(innerWidth < 640 ? ".next" : ".stage")!.getBoundingClientRect()
            .bottom <= innerHeight,
      ),
    ).toBe(true);
    await expect(page.locator(".line-label")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".line-name")).toHaveText("70% match line");
    await expect(page.locator(".line-rule")).toHaveText(rule(width), { useInnerText: true });
  });
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("a tap keeps everything on the first screen, and the button where it was", async ({
    page,
  }) => {
    await open(page);
    const at = (await pill(page, 0).boundingBox())!;
    expect(at.height).toBeGreaterThanOrEqual(44);
    const taken = (await pill(page, 0).locator(".next-name").textContent())!;
    await pill(page, 0).tap();
    await landed(page);
    // the row stays under the finger, and no slot of it offers the skill taken
    expect((await pill(page, 0).boundingBox())!.y).toBeCloseTo(at.y, 0);
    await expect(
      page.locator(".field-row button.field-pill").filter({ hasText: taken }),
    ).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    for (const part of [...(await firstScreen(page)), done(page), delta(page)]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

/**
 * What one screen holds: the question, the skills, the groups, the total, the steps, the pile. A
 * phone's matches by name follow right after the steps, and the ads without a score after those.
 */
async function firstScreen(page: Page) {
  const wide = page.viewportSize()!.width >= 1280;
  return [
    page.getByRole("heading", { level: 1 }),
    page.getByRole("list", { name: "Skills counted as yours" }),
    // each group's count and words; a turned group's dots are told apart below
    ...(await page
      // those without a score come last, and on a narrow screen far below
      .locator(
        // on a narrow screen the farthest group is under the matches by name
        `.group-label${wide ? "" : ':not([data-group="more"])'} :is(.group-count, .group-words):visible`,
      )
      .all()),
    over(page),
    // on a wide screen the matches are dots on the rows of the mass, held below with it
    ...(wide ? [] : [page.locator('[data-dots="over"]')]),
    // stacked on a narrow screen: the two nearest groups are whole, the farthest runs on below
    // (those without a score are no group short of the line: a phone has them last of all)
    ...(wide
      ? await short(page).all()
      : (await short(page).and(page.locator(":not(.dots-unscored)")).all()).slice(0, 2)),
    // a narrow screen's steps are one row that scrolls sideways: the two first are whole in it
    ...(await page.locator(".field-row .field-pill").all()).slice(0, wide ? undefined : 2),
    ...(wide
      ? [
          page.locator(".far-all p"),
          page.getByRole("list", { name: "Best matches" }).locator("li").last(),
        ]
      : []),
  ];
}

/*
 * The worst case for the first screen of a phone, as fixed input: hand-made ads with titles far too
 * long for two lines, and a stack whose seven chips take three rows. None of it is shown to anyone.
 */
const SKILLS = [
  ["python", "Python"],
  ["linux", "Linux"],
  ["kubernetes", "Kubernetes"],
  ["test-automation", "Test automation"],
  ["machine-learning", "Machine learning"],
  ["observability", "Observability"],
  ["ci-cd", "CI/CD"],
] as const;
const LONG = "Senior Software Engineer for Distributed Embedded Platforms and Developer Tooling";

function longPayload() {
  // 30 ads are over the line as it is (all four skills), 70 more once Python is added (two of
  // four, then three): each names four, as an offer counts no other (SPEC 11.4)
  const ads = Array.from({ length: 100 }, (_, i) => (i < 30 ? [1, 2, 3, 4] : [1, 2, 0, 7]));
  const unowned = [["rust", "Rust"]];
  return {
    v: 2,
    generatedAt: "2026-01-01T00:00:00.000Z",
    skills: [...SKILLS, ...unowned].map(([slug, name]) => ({ slug, name, category: "languages" })),
    ids: ads.map((_, i) => `greenhouse:${i}`),
    titles: ads.map((_, i) => `${LONG} ${i}`),
    companies: ads.map(() => "A Company With A Rather Long Registered Name AB"),
    sources: ads.map(() => 1),
    workplaces: ads.map(() => 0),
    regions: ads.map(() => 1),
    languageCodes: ["en"],
    languages: ads.map(() => 0),
    window: {
      days: 45,
      since: "2025-11-17T00:00:00.000Z",
      until: "2026-01-01T00:00:00.000Z",
    },
    offsets: ads.reduce((offsets, ad) => [...offsets, offsets.at(-1)! + ad.length], [0]),
    skillIndexes: ads.flat(),
    halfWeights: ads.flat().map(() => 4),
  };
}

/**
 * The page's own font, none (its stand-in, as when a slow network loses the race), or a wide system
 * font, as on a machine without the stand-in's source.
 */
const FONTS = ["in its own font", "with the font blocked", "in a wide system font"] as const;

async function useFont(page: Page, font: (typeof FONTS)[number]) {
  if (font === FONTS[1]) await blockWebFont(page);
  if (font === FONTS[2]) await wideFallback(page);
}

test.describe("on a phone, at its worst", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const font of FONTS) {
    test(`with more chips than one row holds the crossing still fits the first screen, ${font}`, async ({
      page,
    }) => {
      await useFont(page, font);
      await page.route("**/api/field*", (route) => route.fulfill({ json: longPayload() }));
      await page.addInitScript(
        (skills) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills })),
        SKILLS.slice(1).map(([slug]) => slug),
      );
      await open(page);
      // a finger where the row is: nothing may scroll to make room, unlike a locator's tap
      const row = (await rows(page)
        .filter({ hasText: /Python/ })
        .boundingBox())!;
      // with a line of text to spare under the row
      expect(row.y + row.height).toBeLessThanOrEqual(844 - 24);
      // the header keeps to one row
      expect((await page.locator("header").first().boundingBox())!.height).toBeLessThan(64);
      // these rows arrived with the data: a tap is taken once they have been there a moment
      await page.waitForTimeout(600);
      await page.touchscreen.tap(row.x + row.width / 2, row.y + row.height / 2);
      await expect(dots(page)).toHaveAttribute("data-flight", "landed");
      await expect(delta(page)).toHaveText("+70");

      // two rows of chips, what adds one after the last, and the rest one press away
      const more = page.getByRole("button", { name: /^\+\d+ more$/ });
      await expect(more).toBeInViewport({ ratio: 1 });
      const measure = () =>
        page.locator(".chips li[data-chip]:visible button").evaluateAll((all) =>
          all.map((chip) => {
            const { left, right, top, height } = chip.getBoundingClientRect();
            return {
              name: chip.textContent,
              in: left >= 0 && right <= innerWidth,
              height,
              top,
              target: parseFloat(getComputedStyle(chip, "::after").height),
            };
          }),
        );
      const shown = await measure();
      expect(new Set(shown.map((chip) => chip.top)).size).toBeLessThanOrEqual(2);
      const folded = Number(/\d+/.exec((await more.textContent())!)![0]);
      expect(shown.length + folded).toBe(SKILLS.length);
      for (const chip of shown) {
        expect(chip.in).toBe(true);
        expect(chip.height).toBeGreaterThanOrEqual(32);
        expect(chip.height).toBeLessThanOrEqual(36);
        expect(chip.target).toBeGreaterThanOrEqual(44);
      }
      await expect(page.getByRole("button", { name: "Add a skill" })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      for (const part of [...(await firstScreen(page)), done(page)]) {
        await expect(part).toBeInViewport({ ratio: 1 });
      }
      // opened, every chip is whole, in the order they were taken
      await more.click();
      const all = await measure();
      expect(all.map((chip) => chip.name)).toEqual([
        ...SKILLS.slice(1).map(([, name]) => name),
        "Python",
      ]);
      for (const chip of all) expect(chip.in).toBe(true);
      // a long title is not cut: all of it is drawn
      const title = page.locator('[aria-label="Best matches"] li[data-slot="0"]').getByText(LONG);
      expect(await title.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      expect(await title.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("the first five seconds", () => {
  test("says it is an example, and starting with one's own empties it and takes the focus", async ({
    page,
  }) => {
    await open(page);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "See which tech jobs your CV matches, and what to learn next.",
      }),
    ).toBeVisible();
    await expect(whose(page)).toHaveText("Example: a frontend developer");
    await page.getByRole("button", { name: "Type my skills" }).click();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
    await expect(search(page)).toBeFocused();
    await expect(starterTitle(page)).toBeVisible();
  });
});

const starterTitle = (page: Page) => page.getByRole("heading", { name: "Add the skills you know" });

/** The ads a list stands for: one row may hold several openings of one title at one company. */
const adsListed = async (rows: Locator) =>
  (await rows.allTextContents()).reduce(
    (sum, text) => sum + Number(/(\d+) openings/.exec(text)?.[1] ?? 1),
    0,
  );

test("a row adds its skill, and one link lists the ads each would move", async ({ page }) => {
  await open(page);
  const promised = await gain(page);
  const chipsBefore = await chips(page).count();
  await seeAds(page).click();
  const dialog = page.getByRole("dialog", { name: /moves over the 70% line$/ });
  await expect(dialog.getByRole("link").first()).toBeVisible();
  const more = dialog.getByRole("button", { name: "Show more" });
  while (await more.count()) await more.click();
  await expect.poll(() => adsListed(dialog.getByRole("link"))).toBe(promised);
  // the other steps' lists are a tab away, each as long as its step promises
  const tabs = dialog.getByRole("group", { name: "Skill" }).getByRole("button");
  await expect(tabs.first()).toHaveAttribute("aria-pressed", "true");
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-pressed", "true");
  const next = Number(await tabs.nth(1).locator("[data-value]").getAttribute("data-value"));
  while (await more.count()) await more.click();
  await expect.poll(() => adsListed(dialog.getByRole("link"))).toBe(next);
  await page.keyboard.press("Escape");
  await expect(chips(page)).toHaveCount(chipsBefore);
});

test("what was done is said by the total, with the way back beside the skills", async ({
  page,
}) => {
  await open(page);
  const before = await count(page);
  const name = (await pill(page, 0).locator(".next-name").textContent())!;
  await rows(page).first().click();
  const said = page.getByRole("status").filter({ hasText: `from ${name}` });
  await expect(said).toBeInViewport();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(over(page)).toHaveAttribute("data-value", String(before));
});

test("a tap on rows that have just changed places is ignored", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const count0 = await chips(page).count();
  // two clicks in one go: the second lands on a row that has only just arrived there
  await page.evaluate(async () => {
    const click = () =>
      document
        .querySelector('.field-row[data-slot="0"] .field-pill')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    click();
    await new Promise((done) => setTimeout(done, 100));
    click();
  });
  await expect(chips(page)).toHaveCount(count0 + 1);
  await page.waitForTimeout(600);
  await rows(page).first().click();
  await expect(chips(page)).toHaveCount(count0 + 2);
});

test("the list behind a row says what each match is now and what the skill makes it", async ({
  page,
}) => {
  await open(page);
  await seeAds(page).click();
  const links = page.getByRole("dialog", { name: /moves over the 70% line$/ }).getByRole("link");
  await expect(links.first()).toBeVisible();
  const pairs = (await links.allTextContents()).map((text) =>
    [...text.matchAll(/(\d+)%/g)].map((m) => Number(m[1])),
  );
  for (const [now, then] of pairs) {
    expect(now).toBeLessThan(70);
    expect(then).toBeGreaterThanOrEqual(70);
  }
  expect(pairs.map((p) => p[1])).toEqual(pairs.map((p) => p[1]!).sort((a, b) => b - a));
});

test("after removing, undoing and redoing, the pile holds one dot per match", async ({ page }) => {
  await embedded(page);
  await open(page);
  const whole = async () => {
    await landed(page);
    const n = await count(page);
    await expect.poll(async () => (await painted(page)).blobs).toBe(n);
  };
  await whole();
  await rows(page).first().click();
  await whole();
  await page.getByRole("button", { name: "Remove Python" }).click();
  await whole();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await whole();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await whole();
});

/** What a match is: a screen between a phone's and 1440 keeps to the first of the two sentences. */
const rule = (width: number) =>
  `You match an ad when you have 70% of the skills it asks for.${
    width < 1024 || width >= 1440 ? " Must-haves weigh most." : ""
  }`;

for (const width of [1280, 390]) {
  test(`one sentence at the line says what a match is, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const words = page.locator(".line-rule");
    await expect(words).toHaveText(rule(width), { useInnerText: true });
    const [said, total, line, name, sentence] = await Promise.all(
      [".line-label", ".reach-total", "[data-line]", ".line-name", ".line-rule"].map(
        async (part) => (await page.locator(part).boundingBox())!,
      ),
    );
    // the line's name stands on the line, the rule beside it; on a phone over their band
    const height = await words.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight));
    if (width >= 1024) {
      expect(said!.y + said!.height).toBeLessThanOrEqual(total!.y + 1);
      const at = line!.x + line!.width;
      expect(Math.abs(name!.x + name!.width / 2 - at)).toBeLessThanOrEqual(3);
      const start = await words.evaluate(
        (e) => e.getBoundingClientRect().x + parseFloat(getComputedStyle(e).paddingLeft),
      );
      expect(start - (name!.x + name!.width)).toBeGreaterThanOrEqual(8);
      expect(start - (name!.x + name!.width)).toBeLessThanOrEqual(24);
      expect(sentence!.height).toBeLessThanOrEqual(height + 1);
    } else {
      // under the answer, over the band of the matches
      const band = (await page.locator('[data-dots="over"]').boundingBox())!;
      expect(said!.y).toBeGreaterThanOrEqual(total!.y + total!.height);
      expect(said!.y + said!.height).toBeLessThanOrEqual(band.y + 1);
      expect(said!.height).toBeLessThanOrEqual(2 * height + 8);
    }
    await rows(page).first().click();
    await landed(page);
    await expect(words).toHaveText(rule(width), { useInnerText: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`every group keeps its dot size over start, add, undo and empty at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const seen = new Map<string, Set<string>>();
    const look = async () => {
      await landed(page);
      for (const part of (await dots(page).getAttribute("data-dot-sizes"))!.split(" ")) {
        const [group, size] = part.split(":") as [string, string];
        if (group !== "unscored") seen.set(group, (seen.get(group) ?? new Set()).add(size));
      }
    };
    await look();
    await rows(page).first().click();
    await look();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await look();
    await startWithMine(page);
    await look();
    await asked(page).first().click();
    await look();
    expect([...seen.keys()].sort()).toEqual(["more", "one", "over", "two"]);
    for (const [group, sizes] of seen) expect([group, sizes.size]).toEqual([group, 1]);
  });
}

test("a next step says that it adds, and how many more ads", async ({ page }) => {
  await open(page);
  const first = pill(page, 0);
  const added = await gain(page);
  await expect(first).toContainText(`${added} more ads`);
  const plus = await first
    .locator(".next-name")
    .evaluate((e) => getComputedStyle(e, "::before").content);
  expect(plus).toContain("+ ");
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the newest chip, the list of skills and the pile's place, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await (await adding(page)).fill("kubern");
    await search(page).press("Enter");
    await landed(page);
    // never folded away with the older ones
    await expect(page.getByRole("button", { name: "Remove Kubernetes" })).toBeVisible();
    await (await adding(page)).click();
    const list = (await page.getByRole("listbox").boundingBox())!;
    expect(list.width).toBeGreaterThanOrEqual(280);
    expect(list.x).toBeGreaterThanOrEqual(0);
    expect(list.x + list.width).toBeLessThanOrEqual(width);
    for (const option of await page.getByRole("listbox").getByRole("option").all())
      expect((await option.boundingBox())!.height).toBeLessThan(48);
    await page.keyboard.press("Escape");
    // no hole between what names the pile and the first of it on a phone
    // (on a wide screen the pile has no key: the number beside it says what its dots are)
    if (width < 1024) {
      const words = (await page.locator(".goal .phone-key").boundingBox())!;
      const pile = await pileBox(page);
      expect(pile.y - (words.y + words.height)).toBeLessThan(8);
    }
  });
}

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1440, 1200],
] as const) {
  test(`the card stands beside its dot, left of the line, at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    // a dot of the pile, one against the line and one far from it; as it opens and after an add
    for (const add of [false, true]) {
      if (add) {
        await rows(page).first().click();
        await landed(page);
        // the row of steps lies under the fold on a low screen: back to where the dots are pointed at
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      const pile = await pileBox(page);
      const mass = (await page.locator('[data-dots="mass"]').boundingBox())!;
      const line = (await page.locator("[data-line]").boundingBox())!;
      for (const at of [
        { x: pile.x + 8, y: pile.y + 8 },
        { x: mass.x + mass.width - 4, y: mass.y + mass.height / 2 },
        { x: mass.x + mass.width / 4, y: mass.y + 40 },
      ]) {
        await page.mouse.click(at.x, at.y);
        const card = page.getByRole("region", { name: "Selected ad" });
        const box = (await card.boundingBox())!;
        // never over the right column, where what the card's buttons bring is shown
        expect(box.x + box.width).toBeLessThanOrEqual(line.x + line.width);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        // whole, and its dot in sight beside it
        expect(await card.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
        const beside = at.x < box.x || at.x > box.x + box.width;
        expect(beside, `${at.x},${at.y} is under the card`).toBe(true);
        await card.getByRole("button", { name: "Close" }).click();
        await expect(card).toHaveCount(0);
      }
    }
  });
}

test("the chosen dot keeps its ring while the pointer is elsewhere", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const mass = (await page.locator('[data-dots="mass"]').boundingBox())!;
  const chosen = { x: mass.x + mass.width - 4, y: mass.y + mass.height / 2 };
  /** Opaque ink just above the dot, where only its ring can be. */
  const ring = () =>
    dots(page).evaluate((field, at) => {
      const canvas = field.querySelector("canvas")!;
      const from = canvas.getBoundingClientRect();
      const scale = canvas.width / from.width;
      const { data } = canvas
        .getContext("2d")!
        .getImageData((at.x - from.left - 12) * scale, (at.y - from.top - 12) * scale, 24, 24);
      return data.reduce((n, v, i) => (i % 4 === 3 && v > 200 ? n + 1 : n), 0);
    }, chosen);
  const bare = await ring();
  await page.mouse.click(chosen.x, chosen.y);
  await page.mouse.move(mass.x + 200, mass.y + 30);
  await expect.poll(ring).toBeGreaterThan(bare);
});

test("after the first skill no step without a gain stands beside one with", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  await page
    .locator(".starter-skill")
    .filter({ hasText: /^Add Python/ })
    .click();
  await landed(page);
  const figures = await page
    .locator(".field-pill:not([aria-disabled]) .next-count")
    .allInnerTexts();
  expect(figures.length).toBeGreaterThan(0);
  for (const text of figures) expect(text).toMatch(/^[1-9][\d,]* (more ads?|closer)$/);
});

for (const size of ["100%", "200%"]) {
  test(`the newcomers' words keep clear of the dots at 320 with text at ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await blockWebFont(page);
    await open(page);
    await page.addStyleTag({ content: `html { font-size: ${size} }` });
    // by the keyboard: under load WebKit goes on scrolling to the step after the pointer is down,
    // and releases it over the dots
    await pill(page, 0).press("Enter");
    await landed(page);
    await expect(done(page)).toContainText("from");
    const lit = () =>
      dots(page).evaluate((field) => {
        const canvas = field.querySelector("canvas")!;
        const from = canvas.getBoundingClientRect();
        const scale = canvas.width / from.width;
        const label = document.querySelector('[data-testid="done"]')!;
        const count = (left: number, top: number, width: number, height: number) => {
          const { data } = canvas
            .getContext("2d")!
            .getImageData(
              (left - from.left) * scale,
              (top - from.top) * scale,
              Math.max(1, width * scale),
              Math.max(1, height * scale),
            );
          let found = 0;
          for (let i = 3; i < data.length; i += 4) if (data[i]! > 128) found++;
          return found;
        };
        const lines = [...label.getClientRects()];
        return {
          under: lines.reduce((n, l) => n + count(l.left, l.top, l.width, l.height), 0),
        };
      });
    await expect.poll(async () => (await lit()).under).toBe(0);
    // and the whole pile is drawn clear of them, once the newcomers have stopped standing out
    await expect.poll(async () => (await painted(page)).blobs).toBe(await count(page));
  });
}

for (const by of ["a click on the head", "a tap on the dots"]) {
  test.describe(by, () => {
    const tap = by === "a tap on the dots";
    test.use(tap ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});

    test("lists the ads missing one skill by that skill, each with what it would be", async ({
      page,
    }) => {
      await open(page);
      const added = await gain(page);
      const head = page.locator(".group-label:visible").filter({ hasText: "1 skill away" });
      if (tap) await head.getByRole("button").tap();
      else await head.getByRole("button").click();
      const dialog = page.getByRole("dialog", { name: "1 skill away" });
      // most ads first, so the first is the step the row under the field leads with
      const first = dialog.getByRole("region").first();
      await expect(first.getByRole("heading")).toContainText(`${added} ads`);
      await expect(first.getByRole("link")).toHaveCount(3);
      for (const row of await first.getByRole("link").all())
        await expect(row).toContainText(/→ would be \d+%/);
      await first.getByRole("button", { name: /^Show all/ }).click();
      await expect.poll(() => adsListed(first.getByRole("link"))).toBe(added);
      const chipsBefore = await chips(page).count();
      await first.getByRole("heading").getByRole("button").click();
      await expect(dialog).toHaveCount(0);
      await expect(chips(page)).toHaveCount(chipsBefore + 1);
    });
  });
}

test("a search without a hit shows its message alone", async ({ page }) => {
  await open(page);
  await search(page).fill("zzzz");
  await expect(page.getByText(/^No skill matches “zzzz”/).last()).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("the number says what a step brought, and each offer has a bar as long as its gain", async ({
  page,
}) => {
  await open(page);
  const measured = () =>
    pills(page).evaluateAll((all) =>
      all.map((pill) => ({
        gain: Number(pill.querySelector("[data-metric]")?.getAttribute("data-value") ?? Number.NaN),
        bar: pill.querySelector(".next-bar")?.getBoundingClientRect().width ?? 0,
        border: getComputedStyle(pill).borderTopColor,
      })),
    );
  const offers = await measured();
  const longest = offers.reduce((a, b) => (b.bar > a.bar ? b : a));
  for (const offer of offers) {
    expect(offer.bar / longest.bar).toBeCloseTo(offer.gain / longest.gain, 1);
  }
  // the best says so; the one heavy outline is of the offer whose rings are shown
  await expect(pill(page, 0)).toContainText("Best next");
  await expect(pills(page).filter({ hasText: "Best next" })).toHaveCount(1);
  await expect(pill(page, 0)).toHaveAttribute("data-ringed");
  await expect(page.locator("[data-ringed]")).toHaveCount(1);
  expect(new Set(offers.slice(1).map((offer) => offer.border)).size).toBe(1);
  expect(offers[0]!.border).not.toBe(offers[1]!.border);
  await rows(page).first().click();
  await landed(page);
  await expect(done(page)).toHaveText(/^\+[\d,]+ from \S/);
  const after = await measured();
  const most = after.reduce((x, y) => (y.bar > x.bar ? y : x));
  for (const offer of after) expect(offer.bar / most.bar).toBeCloseTo(offer.gain / most.gain, 1);
});

test("the example is named as one, and starting with yours is the button that stands out", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "Example: a frontend developer" })).toBeVisible();
  const paint = (name: string) =>
    page.getByRole("button", { name }).evaluate((e) => getComputedStyle(e).backgroundColor);
  // the way in with one's own is the CV's button; keeping the example is offered once it is edited
  expect(await paint("Choose your CV (PDF)")).not.toBe("rgba(0, 0, 0, 0)");
  expect(await paint("Type my skills")).toBe("rgba(0, 0, 0, 0)");
  await expect(page.getByRole("button", { name: "Keep this example" })).toHaveCount(0);
  await rows(page).first().click();
  await landed(page);
  expect(await paint("Keep this example")).toBe("rgba(0, 0, 0, 0)");
  await page.getByRole("button", { name: "Keep this example" }).click();
  await expect(page.getByRole("heading", { name: "My skills" })).toBeVisible();
});

/** The accent's pixels as they are seen, so that nothing may lie over them: in a shot of the pile. */
const accentSeen = async (page: Page) => {
  const shot = await page.screenshot({ clip: await pileBox(page) });
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    let lit = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 150 && data[i]! - data[i + 1]! > 90) lit++;
    }
    return lit / (image.width * image.height);
  }, shot.toString("base64"));
};

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`the matches are seen in the accent past the line at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    // not a few stray pixels: the pile is dots, a good share of the rows it takes
    await expect.poll(() => accentSeen(page)).toBeGreaterThan(0.02);
  });
}

test("the words over the groups keep clear of each other on a phone", async ({ page: opened }) => {
  let page = opened;
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    page = await freshPage(page);
    await open(page);
    const boxes = await page.locator(".group-label:visible").evaluateAll((labels) =>
      labels.map((label) => {
        // the words' own boxes, not those of the blocks that hold them
        const texts = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
        const lines: DOMRect[] = [];
        while (texts.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(texts.currentNode);
          lines.push(...[...range.getClientRects()].filter((r) => r.width > 0));
        }
        return {
          left: Math.min(...lines.map((r) => r.left)),
          right: Math.max(...lines.map((r) => r.right)),
          top: Math.min(...lines.map((r) => r.top)),
          bottom: Math.max(...lines.map((r) => r.bottom)),
        };
      }),
    );
    expect(boxes).toHaveLength(3);
    const dotted = await Promise.all(
      (await short(page).all()).map(async (e) => (await e.boundingBox())!),
    );
    const others = [
      ...boxes,
      ...dotted.map((d) => ({ left: d.x, right: d.x + d.width, top: d.y, bottom: d.y + d.height })),
    ];
    for (const [i, a] of boxes.entries()) {
      for (const [j, b] of others.entries()) {
        if (i === j) continue;
        const air = Math.max(
          a.left - b.right,
          b.left - a.right,
          a.top - b.bottom,
          b.top - a.bottom,
        );
        expect(air, `at ${width}: head ${i} and ${j}`).toBeGreaterThanOrEqual(j < 3 ? 2 : 0);
      }
    }
  }
});

test.describe("the list of a group", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("is sorted closest first, in all three", async ({ page }) => {
    await embedded(page);
    await open(page);
    for (const group of [0, 1, 2]) {
      // a dot of the group, in the page's own places: a finger on it opens its ad
      const at = await page.locator("[data-field] canvas").evaluate((canvas, group) => {
        canvas.scrollIntoView({ block: "center" });
        const {
          x,
          y,
          group: of,
        } = (
          canvas as HTMLCanvasElement & {
            snapshot: () => { x: number[]; y: number[]; group: number[] };
          }
        ).snapshot();
        const i = of.findIndex((g, k) => g === group && x[k]! >= 0);
        const box = canvas.getBoundingClientRect();
        return { x: box.left + x[i]!, y: box.top + y[i]! };
      }, group);
      await page.touchscreen.tap(at.x, at.y);
      await page.getByRole("button", { name: /^All [\d,]+ in this group$/ }).tap();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("link").first()).toBeVisible();
      // one skill away stands under the skill that is missing: each such list by itself
      const lists = await dialog
        .getByRole("list")
        .filter({ has: page.getByRole("link") })
        .all();
      let ads = 0;
      for (const list of lists) {
        const percents = (await list.getByRole("link").allTextContents()).map((text) =>
          Number(/(\d+)%/.exec(text)![1]),
        );
        ads += percents.length;
        expect(percents).toEqual([...percents].sort((a, b) => b - a));
      }
      expect(ads).toBeGreaterThan(1);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });
});

test.describe("on a narrow screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a skill is added from the chip at the end of the chips, keyboard and focus kept", async ({
    page,
  }) => {
    await open(page);
    const chip = page.getByRole("button", { name: "Add a skill", exact: true });
    await expect(search(page)).toBeHidden();
    expect(
      await chip.evaluate((e) =>
        e.closest(".chip-add")!.matches(".chips > li.chip-add:last-child"),
      ),
    ).toBe(true);
    const owned = await chips(page).count();
    await chip.focus();
    await page.keyboard.press("Enter");
    await expect(search(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(chip).toBeFocused();
    await page.keyboard.press("Enter");
    await search(page).fill("kubern");
    await page.keyboard.press("Enter");
    await expect(chips(page)).toHaveCount(owned + 1);
  });

  test("the result can be shared where nothing matches yet", async ({ page }) => {
    await open(page);
    await startWithMine(page);
    await (await adding(page)).fill("airflow");
    await search(page).press("Enter");
    await landed(page);
    await expect(page.locator(".none-title")).toHaveText("No match yet");
    await expect(page.getByRole("button", { name: "Share this result" })).toBeVisible();
  });
});
