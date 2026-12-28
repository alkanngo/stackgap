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
  await expect(rows(page).first()).toHaveText(/^Add /);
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
    test(`three chip rows and two-line titles leave three matches on the first screen, ${font}`, async ({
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
      expect(row.y + row.height).toBeLessThan(844);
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
      for (const slot of [0, 1, 2]) {
        const item = page.locator(`li.best-row[data-slot="${slot}"]`);
        await expect(item).toBeInViewport({ ratio: 1 });
        // with a line of text to spare
        const box = (await item.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(844 - 24);
        // the title is cut at its second line, inside a row of fixed height
        const title = item.getByText(LONG);
        const lines = await title.evaluate(
          (e) => e.clientHeight / Number.parseFloat(getComputedStyle(e).lineHeight),
        );
        expect(Math.round(lines)).toBe(2);
        expect(
          await item.evaluate((e) => e.firstElementChild!.scrollHeight - e.clientHeight),
        ).toBeLessThanOrEqual(0);
      }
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
  const name = (await rows(page).first().locator("span").first().textContent())!.slice(4);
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
