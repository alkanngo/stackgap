import { ROW_PITCH } from "../src/field/layout";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  chips,
  count,
  done,
  delta,
  dots,
  groups,
  landed,
  open,
  over,
  pill,
  pills,
  startWithMine,
  seeAds,
  search,
  adding,
  standOut,
  nearBox,
  painted,
  embedded,
  brought,
  thinSaid,
} from "./field-helpers";

const row = (page: Page, slot: number) => page.locator(`.field-row[data-slot="${slot}"]`);

test("three groups, the nearest against the line, and the total past it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const words = page.locator(".group-label:visible");
  // one row: each column says how many ads it holds and how far away they are
  await expect(words).toHaveText([
    /^[\d,]+\s*3 or more away: list these ads$/,
    /^[\d,]+\s*2 skills away: list these ads$/,
    /^[\d,]+\s*1 skill away/,
  ]);
  // those without a score are no distance from the line: they have their own sentence
  await expect(page.locator(".far-all p")).toHaveText(
    /^[\d,]+ more ads name fewer than two skills, so they have no score$/,
  );
  const boxes = await Promise.all((await words.all()).map((e) => e.boundingBox()));
  const line = (await page.locator("[data-line]").boundingBox())!;
  const total = (await over(page).boundingBox())!;
  expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x);
  expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x);
  expect(line.x + line.width - (boxes[2]!.x + boxes[2]!.width)).toBeLessThanOrEqual(14);
  expect(total.x).toBeGreaterThan(line.x + line.width);
  // the total is by far the largest figure
  const size = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size('main p [data-metric="stack.over"]')).toBeGreaterThan(
    4 * (await size(".group-count")),
  );
});

test("the groups, the total and the ads without a score are all the live ads", async ({ page }) => {
  await open(page);
  const read = async (id: string) =>
    Number(await page.locator(`main [data-metric="${id}"]`).first().getAttribute("data-value"));
  const whole = async () => {
    const short = (await groups(page)).reduce((sum, n) => sum + n, 0);
    expect(short + (await read("stack.over")) + (await read("ads.unscored"))).toBe(
      await read("ads.live"),
    );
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
    .locator(".starter-skill")
    .filter({ hasText: /^Add Python/ })
    .click();
  await landed(page);
  await expect(pills(page).filter({ hasText: / added/ })).toHaveCount(0);
  const singles = page.locator('.field-row [data-metric="stack.moved"]');
  const best = (await singles.count())
    ? Number(await singles.first().getAttribute("data-value"))
    : 0;
  const pairs = page
    .locator(".field-row")
    .filter({ has: page.locator('[data-metric="stack.pair"]') });
  if (best >= 5) return expect(pairs).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Two together" })).toBeVisible();
  const before = await count(page);
  const pair = pairs.first();
  const promised = Number(
    await pair.locator('[data-metric="stack.pair"]').getAttribute("data-value"),
  );
  expect(promised).toBeGreaterThan(best);
  await pair.getByRole("button").click();
  // what the card said, and beside it those that name too few skills to be counted by an offer
  await expect(done(page)).toBeVisible();
  const moved = await brought(page, 2);
  expect(moved.full).toBe(promised);
  expect(await thinSaid(page)).toBe(moved.thin);
  await expect(over(page)).toHaveAttribute("data-value", String(before + promised + moved.thin));
});

test("starting with one's own is no loss, and every first step leads on", async ({ page }) => {
  // ten skills are each added and removed: what is offered then is asked here, not how dots move
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await startWithMine(page);
  await expect(done(page)).toHaveCount(0);
  await expect(delta(page)).toHaveCount(0);
  const starters = page.getByRole("list", { name: "Most asked for" }).getByRole("button");
  await expect(starters).toHaveCount(10);

  // whichever of them is picked first, there is a next choice
  const names = await starters.locator("span:first-child:not(.sr-only)").allTextContents();
  for (const name of names.map((n) => n.replace("Add ", ""))) {
    await starters.filter({ hasText: name }).first().click();
    await landed(page);
    await expect(
      page
        .locator(".field-row .field-pill:not([aria-disabled]), [data-testid=next-steps] li a")
        .first(),
    ).toBeVisible();
    await page.getByRole("button", { name: `Remove ${name}` }).click();
    await landed(page);
  }
});

test("a pair just shown takes the tap once it says it can", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  // the moment the pair's button stops saying it cannot be taken, it is tapped
  await page.evaluate(() => {
    const seen = new MutationObserver(() => {
      const pair = document.querySelector<HTMLButtonElement>(
        '.field-row .field-pill:has([data-metric="stack.pair"])',
      );
      if (!pair || pair.hasAttribute("aria-disabled")) return;
      seen.disconnect();
      document.body.dataset.tapped = pair
        .querySelector("[data-metric]")!
        .getAttribute("data-value")!;
      pair.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    seen.observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await search(page).fill("confluence");
  await search(page).press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-tapped");
  const promised = Number(await page.locator("body").getAttribute("data-tapped"));
  expect(promised).toBeGreaterThan(0);
  await expect(chips(page)).toHaveCount(3);
  // what the card said: the matches after minus before among ads naming four skills or more
  await expect(done(page)).toBeVisible();
  const moved = await brought(page, 2);
  expect(moved.full).toBe(promised);
  expect(await thinSaid(page)).toBe(moved.thin);
});

test("a pair takes over the line exactly as many ads as it says", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  // pairs stand only after a first skill of one's own
  await expect(page.locator('.field-row [data-metric="stack.pair"]')).toHaveCount(0);
  // a first skill that brings next to nothing on its own, so that pairs are offered
  await search(page).fill("confluence");
  await search(page).press("Enter");
  await landed(page);
  await expect(page.getByRole("heading", { name: "Two together" })).toBeVisible();
  const pair = page.locator('.field-row .field-pill:has([data-metric="stack.pair"])').first();
  const promised = Number(await pair.locator("[data-metric]").getAttribute("data-value"));
  expect(promised).toBeGreaterThan(0);
  await page.waitForTimeout(600);
  await pair.click();
  await expect(chips(page)).toHaveCount(3);
  // as many more matches as the card said, and those with fewer skills said beside them
  await expect(done(page)).toBeVisible();
  const moved = await brought(page, 2);
  expect(moved.full).toBe(promised);
  expect(await thinSaid(page)).toBe(moved.thin);
});

for (const way of ["Back", "Escape", "Close"] as const) {
  test(`${way} closes the list of ads and leaves the history clean`, async ({ page }) => {
    await page.goto("/methods");
    await open(page);
    const see = seeAds(page);
    const dialog = page.getByRole("dialog", { name: /moves over the 70% line$/ });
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
  const see = seeAds(page);
  const dialog = page.getByRole("dialog", { name: /moves over the 70% line$/ });
  for (const way of ["Escape", "Escape twice", "Close twice"]) {
    await see.click();
    await expect(dialog).toBeVisible();
    // Its step is in, so there is something to take out.
    await expect.poll(() => page.evaluate(() => history.state?.sheet)).toBe(true);
    // Both clicks go to the button: a real second click can land on whatever the list uncovered.
    if (way === "Close twice")
      await dialog.getByRole("button", { name: "Close" }).evaluate((button: HTMLElement) => {
        button.click();
        button.click();
      });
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
  await seeAds(page).click();
  await page.getByRole("dialog").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/jobs\//);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(dots(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an add that takes nothing over says what did move, and marks those ads", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  // no accent short of the line: the newly near stay black, larger for a moment
  const mass = await standOut(
    page.locator(".starter-skill").filter({ hasText: /^Add Python/ }),
    "mass",
  );
  // the only accent there is that of the rings of the next step, which stand out no more
  expect(mass.most.accent).toBeLessThanOrEqual(mass.rest.accent);
  expect((await painted(page, nearBox)).blobs).toBe(0);
  expect(mass.most.ink).toBeGreaterThan(mass.rest.ink * 1.1);
  await landed(page);
  const one = (await groups(page)).at(-1)!;
  // from no skills at all, every ad one skill away is new there
  await expect(done(page)).toHaveText(`${one} ads are now 1 skill away`);
  await expect(done(page).locator('[data-number-source="difference"]')).toHaveText(String(one));
  await expect(page.locator(".goal")).not.toContainText("+0");
  await expect(page.locator(".next")).not.toContainText("+0");
});

test("few skills rank the next steps by what they bring closer, in words", async ({ page }) => {
  await open(page);
  await startWithMine(page);
  // a skill after which no single other one takes an ad over
  await search(page).fill("confluence");
  await search(page).press("Enter");
  await landed(page);
  await page.mouse.move(5, 5);
  const singles = page
    .getByRole("list", { name: "Skills that move ads over the 70% line" })
    .locator(".field-pill")
    .filter({ hasNot: page.locator('[data-metric="stack.pair"]') });
  await expect(singles.first()).toContainText(/\d closer$/);
  // one measure in the row, none of it nothing, most first
  const counts: number[] = [];
  for (const text of await singles.allTextContents()) {
    expect(text).toMatch(/[1-9][\d,]* closer$/);
    counts.push(Number(text.match(/([\d,]+) closer$/)![1]!.replaceAll(",", "")));
  }
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  await expect(page.locator(".next")).not.toContainText("+0");
});

test("a long name has room on one line on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await embedded(page);
  await open(page);
  // taken out of the example, so that it is offered back
  await page.getByRole("button", { name: "Remove Embedded systems" }).click();
  await landed(page);
  const name = pills(page)
    .filter({ hasText: "Embedded systems" })
    .locator(":scope > span:first-child");
  const [height, line] = await name.evaluate((span) => [
    span.getBoundingClientRect().height,
    parseFloat(getComputedStyle(span).lineHeight),
  ]);
  expect(height).toBeLessThan(line * 1.5);
});

/** For each group of a turned field: how its words and its dots stand to each other. */
const stacked = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
    const from = canvas.getBoundingClientRect();
    const scale = canvas.width / from.width;
    const inked = (left: number, top: number, width: number, height: number) =>
      canvas
        .getContext("2d")!
        .getImageData(
          Math.round((left - from.left) * scale),
          Math.round((top - from.top) * scale),
          Math.round(width * scale),
          Math.round(height * scale),
        )
        .data.some((value, i) => i % 4 === 3 && value > 128);
    return ["one", "two", "more"].map((key) => {
      const box = document.querySelector(`[data-dots="${key}"]`)!.getBoundingClientRect();
      const head = box.width
        ? [...document.querySelectorAll<HTMLElement>(".group-count")]
            .filter((e) => e.checkVisibility())
            .map((e) => e.getBoundingClientRect())
            .filter((e) => e.bottom <= box.top + 1)
            .at(-1)!
        : null;
      return {
        // the words start where the dots do
        flush: Math.abs(head!.left - box.left) <= 4,
        start: inked(box.left, box.top, 8, 8),
        // a full first row reaches the end of the line
        end: inked(box.right - 8, box.top, 8, 8),
        above: inked(box.left, box.top - 8, box.width, 5),
      };
    });
  });

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [900, 900],
] as const) {
  test(`each head starts where its dots do, and the dots are packed, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await embedded(page);
    await open(page);
    for (const step of ["as it opens", "after an add"]) {
      if (step === "after an add") {
        await pill(page, 0).click();
        await landed(page);
      }
      await expect
        .poll(() => stacked(page), { message: step })
        .toEqual(Array(3).fill({ flush: true, start: true, end: true, above: false }));
    }
  });
}

for (const [width, height] of [[1440, 900]] as const) {
  test(`each head ends where its dots do, and the dots are packed, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    /** For each head: dots just left of where it ends, and none in the air just right of it. */
    const ends = () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
        const from = canvas.getBoundingClientRect();
        const scale = canvas.width / from.width;
        const mass = document.querySelector('[data-dots="mass"]')!.getBoundingClientRect();
        const drawn = (left: number, wide: number) => {
          const { data } = canvas
            .getContext("2d")!
            .getImageData(
              Math.round((left - from.left) * scale),
              Math.round((mass.top - from.top) * scale),
              Math.round(wide * scale),
              Math.round(mass.height * scale),
            );
          return data.some((value, i) => i % 4 === 3 && value > 128);
        };
        return [...document.querySelectorAll<HTMLElement>(".group-label")]
          .filter((head) => head.checkVisibility())
          .map((head) => {
            const end = head.getBoundingClientRect().right;
            return `${drawn(end - 8, 8)} ${drawn(end + 1, 7)}`;
          });
      });
    for (const step of ["as it opens", "after an add"]) {
      if (step === "after an add") {
        await pill(page, 0).click();
        await landed(page);
      }
      await expect.poll(ends, { message: step }).toEqual(Array(3).fill("true false"));
    }
  });
}

// The head's button once stood 44px high and reached up over the row of matches, so that a press on
// a match dot opened a list. A dot now wins: the button keeps to its words and the air about them.
test("on a phone a group's head is pressed by its words, and a dot by itself", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const head = page.locator(".mass-rows .group-open").first();
  await head.scrollIntoViewIfNeeded();
  const box = (await head.boundingBox())!;
  const words = (await head.locator(".group-head").boundingBox())!;
  const dots = await page.locator("[data-field] canvas").evaluate((canvas) => {
    const from = canvas.getBoundingClientRect();
    const { dots } = (
      canvas as HTMLCanvasElement & {
        drawn: () => { dots: { x: number; y: number; r: number; group: number }[] };
      }
    ).drawn();
    return dots
      .filter((dot) => dot.r > 0)
      .map((dot) => ({ x: from.left + dot.x, y: from.top + dot.y, r: dot.r, group: dot.group }));
  });
  const nearest = (x: number, y: number) =>
    dots
      .map((dot) => ({ ...dot, far: Math.hypot(dot.x - x, dot.y - y) }))
      .sort((a, b) => a.far - b.far)[0]!;

  // 24px to press by (WCAG 2.5.8), and no head's button on any dot
  expect(box.height).toBeGreaterThanOrEqual(24);
  for (const button of await page.locator(".mass-rows .group-open:visible").all()) {
    const { x, y, width, height } = (await button.boundingBox())!;
    const under = dots.filter(
      (d) => d.x + d.r > x && d.x - d.r < x + width && d.y + d.r > y && d.y - d.r < y + height,
    );
    expect(under).toEqual([]);
  }

  const sheet = page.getByRole("region", { name: "Selected ad" });
  const list = page.getByRole("dialog");
  // where this test once pressed for the list: 18px over the middle of the 44px box
  const old = { x: box.x + box.width / 2, y: words.y - 27 + (words.height + 27) / 2 - 18 };
  const match = nearest(old.x, old.y);
  expect(match.group).toBe(-1);
  // a match dot lies there still, within a row or so of it: the rows are finer the more ads there are
  expect(match.far).toBeLessThanOrEqual(2 * ROW_PITCH);
  // a near miss of that dot, on the side of the old button
  const near = { x: match.x, y: match.y - match.r - 3 };
  expect(nearest(near.x, near.y).group).toBe(-1);
  // the sheet may scroll the page to keep its dot in sight: the places were read before that
  const scrolled = await page.evaluate(() => window.scrollY);
  const back = () => page.evaluate((y) => window.scrollTo(0, y), scrolled);
  await page.mouse.click(match.x, match.y);
  await expect(sheet).toBeVisible();
  const ad = await sheet.textContent();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await back();
  await page.mouse.click(near.x, near.y);
  await expect(sheet).toHaveText(ad!);
  await expect(list).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await back();

  // the words open the list
  await page.mouse.click(words.x + words.width / 2, words.y + words.height / 2);
  await expect(list).toBeVisible();
  await list.getByRole("button", { name: "Close" }).click();
  await expect(list).toBeHidden();

  // and so does the air of the button over them, out of any dot's reach
  const air = { x: box.x + box.width / 2, y: box.y + 1 };
  expect(air.y).toBeLessThan(words.y);
  expect(nearest(air.x, air.y).far).toBeGreaterThan(10);
  await page.mouse.click(air.x, air.y);
  await expect(list).toBeVisible();
});

test.describe("after a skill is added by search on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  /** Adds by the box, which stays open with the focus in it: the next tap takes that away. */
  async function added(page: Page) {
    await open(page);
    await (await adding(page)).fill("kubern");
    // by the keyboard's Go key: Playwright's WebKit sends no click for a tap on an option
    await search(page).press("Enter");
    await expect(page.getByRole("button", { name: "Remove Kubernetes" })).toHaveCount(1);
    await landed(page);
    await expect(search(page)).toBeFocused();
  }

  test("the first tap on Undo undoes it", async ({ page }) => {
    await added(page);
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Remove Kubernetes" })).toHaveCount(0);
  });

  test("the first tap on a next card takes it", async ({ page }) => {
    await added(page);
    const card = page.locator(".field-row .field-pill").first();
    const name = await card.locator(".next-name").textContent();
    await card.tap();
    await expect(
      page.getByRole("button", { name: `Remove ${name!.split(" and ")[0]}` }),
    ).toHaveCount(1);
  });
});
