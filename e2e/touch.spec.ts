/**
 * A phone, worked by finger alone: every press here is a tap. WebKit sends no click after a tap
 * whose pointerdown was prevented, so a mouse or keyboard test says nothing about these flows.
 */
import { devices, type Locator, type Page } from "@playwright/test";
import { asked, chips, open, search } from "./field-helpers";
import { dotsTake, STACKS_TAPPED } from "./taps";
import { expect, test } from "./fixtures";

const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

const chip = (page: Page, name: string) => chips(page).filter({ hasText: name });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** Types into the search box and taps the skill in the list. */
async function pick(page: Page, name: string) {
  const box = search(page);
  await box.tap();
  await box.pressSequentially(name.toLowerCase());
  await page.getByRole("option", { name: new RegExp(`^${name} \\d`) }).tap();
  await expect(page.getByRole("listbox", { name: "Add a skill" })).toBeHidden();
}

test("adds a skill to the example by search, then undoes and redoes it", async ({ page }) => {
  await open(page);
  await expect(chips(page).first()).toBeVisible();
  const before = await chips(page).count();
  await button(page, "Add a skill").tap();
  await pick(page, "Kotlin");
  await expect(chip(page, "Kotlin")).toHaveCount(1);
  await expect(chips(page)).toHaveCount(before + 1);
  await button(page, "Undo").tap();
  await expect(chips(page)).toHaveCount(before);
  await button(page, "Redo").tap();
  await expect(chip(page, "Kotlin")).toHaveCount(1);
  // a chip tapped is taken away
  await chip(page, "Kotlin").tap();
  await expect(chips(page)).toHaveCount(before);
});

test("adds a skill by search when there are none", async ({ page }) => {
  await open(page);
  await button(page, "Type my skills").tap();
  await expect(chips(page)).toHaveCount(0);
  await expect(asked(page).first()).toBeVisible();
  const box = search(page);
  if (!(await box.isVisible())) await button(page, "Add a skill").tap();
  await pick(page, "Kotlin");
  await expect(chip(page, "Kotlin")).toHaveCount(1);
  await expect(chips(page)).toHaveCount(1);
});

test("takes the next step offered", async ({ page }) => {
  await open(page);
  await expect(chips(page).first()).toBeVisible();
  const before = await chips(page).count();
  const next = page.locator(".next-list button").filter({ visible: true }).first();
  await next.tap();
  await expect.poll(() => chips(page).count()).toBeGreaterThan(before);
});

test("taps a dot and reads the ad", async ({ page }) => {
  await open(page);
  const label = page.locator(".group-label:visible").filter({ hasText: "2 skills away" });
  await label.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const block = (await page.locator('[data-dots="two"]').boundingBox())!;
  await page.touchscreen.tap(block.x + block.width / 2, block.y + block.height / 2);
  const sheet = page.getByRole("region", { name: "Selected ad" });
  await sheet.getByRole("link", { name: "Read the ad" }).tap();
  await expect(page).toHaveURL(/\/jobs\/./);
});

/** Taps a dot, and once its card is up scrolls on. Says where the page then stands. */
async function readADotAndScrollOn(page: Page) {
  await open(page);
  const label = page.locator(".group-label:visible").filter({ hasText: "2 skills away" });
  await label.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const block = (await page.locator('[data-dots="two"]').boundingBox())!;
  await page.touchscreen.tap(block.x + block.width / 2, block.y + block.height / 2);
  const sheet = page.getByRole("region", { name: "Selected ad" });
  await expect(sheet).toBeFocused();
  await page.evaluate(() => scrollBy(0, 300));
  return { sheet, moved: await page.evaluate(() => scrollY) };
}

/** Where the page stands once two frames have been drawn: a browser's own scroll has come by then. */
const stands = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY))),
      ),
  );

test("closing a dot's card leaves the page where it was scrolled to", async ({ page }) => {
  const { sheet, moved } = await readADotAndScrollOn(page);
  await sheet.getByRole("button", { name: "Close" }).tap();
  await expect(sheet).toBeHidden();
  expect(await stands(page)).toBe(moved);
});

test("the browser's Back closes only the card, and the page stays", async ({ page }) => {
  const { sheet, moved } = await readADotAndScrollOn(page);
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  expect(await stands(page)).toBe(moved);
});

test("Back from a card's ad returns to where the page was left", async ({ page }) => {
  const { sheet, moved } = await readADotAndScrollOn(page);
  await sheet.getByRole("link", { name: "Read the ad" }).tap();
  await expect(page).toHaveURL(/\/jobs\/./);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(moved);
  await expect(sheet).toBeHidden();
});

test("shares the result and copies its link", async ({ page }) => {
  // the system's sheet and clipboard are stood in for: what is asked of them is what counts
  await page.addInitScript(() => {
    const asked: string[] = [];
    Object.assign(window, { asked });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ url }: { url: string }) => void asked.push(`share ${url}`),
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (url: string) => void asked.push(`copy ${url}`) },
    });
  });
  await open(page);
  await button(page, "Share this result").tap();
  await expect(page).toHaveURL(/\/r\/./);
  await button(page, "Copy link").tap();
  await expect(page.getByRole("status").filter({ hasText: "Link copied." })).toBeVisible();
  await button(page, "Share").tap();
  const url = page.url();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { asked: string[] }).asked))
    .toEqual([`copy ${url}`, `share ${url}`]);
});

test("adds, filters, opens, keeps and drops an ad on the jobs pages", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "stackgap:simulator:v1";
    if (!localStorage.getItem(key)) localStorage.setItem(key, '{"v":1,"skills":[]}');
  });
  await page.goto("/jobs");
  await expect(page.getByText("Add your skills to see your match")).toBeVisible();
  await pick(page, "Python");
  await expect(page.getByText(/^Your skills: /)).toContainText("Python");
  const narrow = page.getByRole("button", { name: /^Filters/ });
  if (await narrow.isVisible()) await narrow.tap();
  await page.getByText("Only ads I match").tap();
  await expect(page).toHaveURL(/[?&]over=1/);
  await page.goto("/jobs?sort=newest");
  const title = page.getByTestId("job-list").locator("h2 a").first();
  await expect(page.getByText(/^Your skills: /)).toBeVisible();
  await title.tap();
  await expect(page).toHaveURL(/\/jobs\/./);
  const have = button(page, /^I have this: /).first();
  const name = (await have.getAttribute("aria-label"))!.replace("I have this: ", "");
  await have.tap();
  await expect(button(page, `I don't have this: ${name}`)).toBeVisible();
  const save = button(page, /^Saved?($|:)/).first();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.tap();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await save.tap();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("adds a skill to the trends chart", async ({ page }) => {
  await page.goto("/trends?data=sweden&view=month&skills=java,python");
  await expect(page.locator('[data-line="java"]')).toBeVisible();
  await pick(page, "Docker");
  await expect(page.locator('[data-line="docker"]')).toHaveCount(1);
});

for (const width of [320, 390, 768]) {
  for (const [name, skills] of Object.entries(STACKS_TAPPED)) {
    // the big stack has the most rows: its presses are shared out among three tests
    const parts = name === "a big stack" ? 3 : 1;
    for (let part = 0; part < parts; part++) {
      const which = parts > 1 ? `, ${part + 1}` : "";
      test(`a dot always wins over a group's words, ${name} at ${width}${which}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await dotsTake(page, skills, (x, y) => page.touchscreen.tap(x, y), [part, parts]);
      });
    }
  }
}

test.describe("with a mouse", () => {
  test.use({ hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
  // the columns of a wide screen have many rows: their presses are shared out among six tests
  const PARTS = 6;
  for (const width of [1024, 1440]) {
    for (const [name, skills] of Object.entries(STACKS_TAPPED)) {
      for (let part = 0; part < PARTS; part++) {
        test(`a dot always wins over a group's words, ${name} at ${width}, ${part + 1}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await dotsTake(page, skills, (x, y) => page.mouse.click(x, y), [part, PARTS]);
        });
      }
    }
  }
});

/** Where the page stands, once what follows a change has had two frames. */
const settledScroll = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY))),
      ),
  );

for (const [width, name] of [
  [320, "a big stack"],
  [390, "a stack with no match"],
  [390, "a big stack"],
] as const) {
  test(`the page stays where it is while a dot's card opens and closes, ${name} at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, `/?skills=${STACKS_TAPPED[name]!.join(",")}`);
    // the first, the middle and the last dot of the matches, and the first of each other group
    const spots = await page.locator("[data-field] canvas").evaluate((canvas) => {
      type Dot = { x: number; y: number; r: number; group: number };
      const { dots } = (canvas as HTMLCanvasElement & { drawn: () => { dots: Dot[] } }).drawn();
      const from = canvas.getBoundingClientRect();
      return [-1, 0, 1, 2].flatMap((group) => {
        const of = dots.filter((dot) => dot.group === group && dot.r > 0);
        const taken = group < 0 ? [of[0], of[of.length >> 1], of.at(-1)] : [of[0]];
        return taken.flatMap((dot) =>
          dot ? [{ x: from.left + dot.x, y: from.top + dot.y + scrollY, group }] : [],
        );
      });
    });
    expect(spots.length).toBeGreaterThan(0);

    const card = page.getByRole("region", { name: "Selected ad" });
    const ways = [
      () => page.keyboard.press("Escape"),
      () => card.getByRole("button", { name: "Close" }).tap(),
    ];
    for (const spot of spots) {
      for (const leave of ways) {
        // mid-screen, well above where the card opens, so the page has no reason of its own to move
        await page.evaluate(
          (y) => scrollTo({ top: y - innerHeight / 2, behavior: "instant" }),
          spot.y,
        );
        const before = await settledScroll(page);
        await page.touchscreen.tap(spot.x, spot.y - before);
        await expect(card).toBeFocused();
        const opened = await settledScroll(page);
        expect(Math.abs(opened - before), `group ${spot.group}, opened`).toBeLessThanOrEqual(1);
        await leave();
        await expect(card).toBeHidden();
        const closed = await settledScroll(page);
        expect(Math.abs(closed - before), `group ${spot.group}, closed`).toBeLessThanOrEqual(1);
      }
    }
  });
}

for (const width of [320, 390]) {
  test(`adding and removing a skill moves the page no more than it grows, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, `/?skills=${STACKS_TAPPED["a big stack"].join(",")}`);
    // `what` stands this far down the screen when it is tapped, and what is under it says by how
    // much the page above it really changed
    const press = async (what: Locator, below: string) => {
      await what.evaluate((e) =>
        scrollBy({ top: e.getBoundingClientRect().top - 300, behavior: "instant" }),
      );
      const place = () =>
        page.locator(below).evaluate((e) => e.getBoundingClientRect().top + scrollY);
      const scrolled = await settledScroll(page);
      const stood = await place();
      // pressed where it stands: tap() would first scroll by its own judgement
      const box = (await what.boundingBox())!;
      await page.touchscreen.tap(box.x + 20, box.y + box.height / 2);
      await expect.poll(() => page.locator(".field-row[aria-busy=true]").count()).toBe(0);
      const moved = Math.abs((await settledScroll(page)) - scrolled);
      const grown = Math.abs((await place()) - stood);
      expect(moved, `${below}: moved ${moved}, grown ${grown}`).toBeLessThanOrEqual(grown + 1);
    };
    const held = await chips(page).count();
    await press(chips(page).first(), ".stage");
    await expect(chips(page)).toHaveCount(held - 1);
    // rows that have just changed places take no tap for 600ms, as the app has it (SETTLE_MS)
    await page.waitForTimeout(700);
    await press(page.locator(".field-row .field-pill").first(), ".stage");
    await expect(chips(page)).toHaveCount(held);
  });
}
