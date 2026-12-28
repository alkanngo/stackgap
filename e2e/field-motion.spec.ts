import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
const rows = (page: Page) =>
  page
    .getByRole("list", { name: "Skills that move ads over the line" })
    .getByRole("button", { name: /^Add / });
const chips = (page: Page) => page.getByRole("list", { name: "Skills counted as yours" });
const dots = (page: Page) => page.getByRole("application");
const delta = (page: Page) => page.getByTestId("done");
const fresh = (page: Page) =>
  page.getByRole("list", { name: "Best matches" }).getByText("new", { exact: true });

async function open(page: Page) {
  await page.goto("/");
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
}

const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
const gain = async (page: Page) =>
  Number(
    await page
      .locator('.field-row[data-slot="0"] [data-metric="stack.moved"]')
      .getAttribute("data-value"),
  );

/** Clicks the first row and reads, frame by frame, what is on screen until the dots land. */
const watchFirstRow = (page: Page) =>
  page.evaluate(
    () =>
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
  expect(seen.kept).toBeGreaterThan(0);
  expect(seen.opacity).toBe(1);
  // counted up with the landing dots, not switched in one step
  expect(seen.totals.length).toBeGreaterThan(2);
  await expect(over(page)).toHaveAttribute("data-value", String(before + added));
  await expect(over(page)).toHaveText((before + added).toLocaleString("en-US"));
  await expect(delta(page)).toContainText(
    `added: ${added.toLocaleString("en-US")} ads crossed the line`,
  );
  // and short, beside the total
  await expect(page.getByTestId("delta")).toHaveText(`+${added.toLocaleString("en-US")}`);
  await expect(fresh(page).first()).toBeVisible();

  // and backwards
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  await expect(delta(page)).toContainText(`${added.toLocaleString("en-US")} ads fell back`);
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
  expect(await delta(page).textContent()).toContain(`${added.toLocaleString("en-US")} ads crossed`);
});

test("rows line up, say their sentence, and explain shared ads", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Each dot is one live ad.")).toBeVisible();
  await expect(rows(page).first()).toHaveText(/^\+Add /);
  const boxes = await Promise.all((await rows(page).all()).map((row) => row.boundingBox()));
  // the buttons are as wide as their words, and start under one another
  expect(new Set(boxes.map((box) => box!.x)).size).toBe(1);
  await expect(
    page
      .locator(".field-row")
      .filter({ hasText: /\d shared with / })
      .first(),
  ).toBeVisible();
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

  test("chips wrap, and both totals, two rows, the pile and what was done are on the first screen", async ({
    page,
  }) => {
    await open(page);
    for (const part of await firstScreen(page)) await expect(part).toBeInViewport({ ratio: 1 });
    await rows(page).first().tap();
    await expect(dots(page)).toHaveAttribute("data-flight", "landed");
    expect(
      await chips(page).evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    for (const part of [...(await firstScreen(page)), delta(page), page.getByTestId("delta")]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
  });
});

/** What a phone's first screen holds: the sentence, the skills, both totals, two rows, the pile. */
async function firstScreen(page: Page, shownRows = 2) {
  return [
    page.getByRole("heading", { level: 1 }),
    chips(page),
    page.locator('main p [data-metric="stack.reach.one"]'),
    over(page),
    ...Array.from({ length: shownRows }, (_, slot) => [
      page.locator(`.field-row[data-slot="${slot}"]`),
      page.locator(`[data-dots="row${slot}"]`),
    ]).flat(),
    page.locator("[data-phone-pile]"),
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
  // 30 ads are over the line as it is (Linux), 70 more once Python is added
  const ads = Array.from({ length: 100 }, (_, i) => (i < 30 ? [1] : [1, 0]));
  return {
    v: 1,
    generatedAt: "2026-01-01T00:00:00.000Z",
    skills: SKILLS.map(([slug, name]) => ({ slug, name, category: "languages" })),
    ids: ads.map((_, i) => `greenhouse:${i}`),
    titles: ads.map((_, i) => `${LONG} ${i}`),
    companies: ads.map(() => "A Company With A Rather Long Registered Name AB"),
    sources: ads.map(() => 1),
    workplaces: ads.map(() => 0),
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
  if (font === FONTS[0]) return;
  await page.route("**/*.woff2", (route) => route.abort());
  if (font === FONTS[2]) {
    await page.addInitScript(() =>
      addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important }';
        document.head.append(style);
      }),
    );
  }
}

test.describe("on a phone, at its worst", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const font of FONTS) {
    test(`with three chip rows the crossing still fits the first screen, ${font}`, async ({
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
        .filter({ hasText: /Add Python/ })
        .boundingBox())!;
      // with a line of text to spare under the row
      expect(row.y + row.height).toBeLessThanOrEqual(844 - 24);
      // the header keeps to one row
      expect((await page.locator("header").first().boundingBox())!.height).toBeLessThan(64);
      // these rows arrived with the data: a tap is taken once they have been there a moment
      await page.waitForTimeout(600);
      await page.touchscreen.tap(row.x + row.width / 2, row.y + row.height / 2);
      await expect(dots(page)).toHaveAttribute("data-flight", "landed");
      await expect(delta(page)).toContainText("70 ads crossed");

      const tops = await chips(page)
        .getByRole("button")
        .evaluateAll((all) => all.map((chip) => chip.getBoundingClientRect().top));
      expect(tops).toHaveLength(7);
      expect(new Set(tops).size).toBe(3);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      // the only row has gone with its skill
      for (const part of [...(await firstScreen(page, 0)), delta(page)]) {
        await expect(part).toBeInViewport({ ratio: 1 });
      }
      // a long title is not cut: all of it is drawn
      const title = page.locator('li.best-row[data-slot="0"]').getByText(LONG);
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
      page.getByRole("heading", { level: 1, name: /Ads you match move over the line/ }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Example, not yours" })).toBeVisible();
    await page.getByRole("button", { name: "Start with mine" }).click();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Add a skill you know" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Your skills", exact: true })).toBeVisible();
  });
});

test("a row adds its skill, and a link of its own lists the ads it would move", async ({
  page,
}) => {
  await open(page);
  const promised = await gain(page);
  const chipsBefore = await chips(page).getByRole("button").count();
  await page
    .locator('.field-row[data-slot="0"]')
    .getByRole("button", { name: /^See the / })
    .click();
  const dialog = page.getByRole("dialog", { name: /moves over the line$/ });
  await expect(dialog.getByRole("link").first()).toBeVisible();
  const more = dialog.getByRole("button", { name: "Show more" });
  while (await more.count()) await more.click();
  await expect(dialog.getByRole("link")).toHaveCount(promised);
  await page.keyboard.press("Escape");
  await expect(chips(page).getByRole("button")).toHaveCount(chipsBefore);
});

test("what was done is said where it was done, with a way back", async ({ page }) => {
  await open(page);
  const before = await count(page);
  const name = (await rows(page).first().locator(".font-bold").textContent())!.slice(4);
  await rows(page).first().click();
  const said = page.getByRole("status").filter({ hasText: `${name} added` });
  await expect(said).toBeInViewport();
  await said.getByRole("button", { name: "Undo" }).click();
  await expect(over(page)).toHaveAttribute("data-value", String(before));
});

test("a tap on rows that have just changed places is ignored", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const count0 = await chips(page).getByRole("button").count();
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
  await expect(chips(page).getByRole("button")).toHaveCount(count0 + 1);
  await page.waitForTimeout(600);
  await rows(page).first().click();
  await expect(chips(page).getByRole("button")).toHaveCount(count0 + 2);
});

test("the list behind a row says what each match is now and what the skill makes it", async ({
  page,
}) => {
  await open(page);
  await page
    .locator('.field-row[data-slot="0"]')
    .getByRole("button", { name: /^See the / })
    .click();
  const links = page.getByRole("dialog", { name: /moves over the line$/ }).getByRole("link");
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

/** Which places of the pile are drawn: one flag per place in its box, row by row. */
const pile = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-dots="over"]')!;
    const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
    const cols = Number(getComputedStyle(box).getPropertyValue("--c"));
    const rows = Number(getComputedStyle(box).getPropertyValue("--r"));
    const at = box.getBoundingClientRect();
    const from = canvas.getBoundingClientRect();
    const scale = canvas.width / from.width;
    const pitch = at.width / cols;
    const context = canvas.getContext("2d")!;
    return Array.from({ length: cols * rows }, (_, k) => {
      const x = (at.left - from.left + ((k % cols) + 0.5) * pitch) * scale;
      const y = (at.top - from.top + (Math.floor(k / cols) + 0.5) * pitch) * scale;
      return context.getImageData(Math.round(x), Math.round(y), 1, 1).data[3]! > 0;
    });
  });

test("after removing, undoing and redoing, the pile has no hole", async ({ page }) => {
  await open(page);
  const whole = async () => {
    await expect(dots(page)).toHaveAttribute("data-flight", "landed");
    const n = await count(page);
    await expect.poll(async () => (await pile(page)).lastIndexOf(true)).toBe(n - 1);
    expect((await pile(page)).slice(0, n).every(Boolean)).toBe(true);
  };
  await rows(page).first().click();
  await whole();
  await page.getByRole("button", { name: "Remove Python" }).click();
  await whole();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await whole();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await whole();
});
