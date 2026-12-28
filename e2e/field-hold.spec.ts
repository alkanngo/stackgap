import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const dots = (page: Page) => page.getByRole("application");
const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
const pill = (page: Page, slot: number) =>
  page.locator(`.field-row[data-slot="${slot}"] .field-pill`);
const pills = (page: Page) => page.locator(".field-row .field-pill");
const landed = (page: Page) => expect(dots(page)).toHaveAttribute("data-flight", "landed");

async function open(page: Page) {
  await page.goto("/");
  await landed(page);
}

/** The words of the rows and the places of their dots. */
const rows = (page: Page) =>
  page.locator(".field-row").evaluateAll((all) =>
    all.map((row) => {
      const box = row.querySelector("[data-dots]")!.getBoundingClientRect();
      return `${row.querySelector(".field-see")!.textContent} ${box.width}`;
    }),
  );

test("the rows stay as they were read until the last dot has landed", async ({ page }) => {
  await open(page);
  const before = await rows(page);
  const names = await pills(page).allTextContents();
  const name = names[0]!.replace(/^\+Add |best$/g, "");
  const total = await count(page);
  const promised = Number(
    await page.locator('.field-row[data-slot="0"] [data-metric]').getAttribute("data-value"),
  );
  await pill(page, 0).click();
  await expect(pill(page, 0)).toContainText(`${name} added`);
  expect(await rows(page)).toEqual(before);
  // the difference comes with the landing, not ahead of the total
  await expect(page.getByTestId("delta")).toHaveCount(0);
  // another row cannot be hit meanwhile
  await pill(page, 1).dispatchEvent("click");
  await expect(page.getByTestId("delta")).toHaveText(`+${promised}`);
  expect(await count(page)).toBe(total + promised);
  await expect(pill(page, 0)).toContainText(`${name} added`);
  // then the rows move up, one skill more than before and no other
  await expect(pill(page, 0)).not.toContainText("added");
  expect(await rows(page)).not.toEqual(before);
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(7);
  await expect(pill(page, 0)).toBeFocused();
});

test("with reduced motion the new rows are there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const first = await pill(page, 0).textContent();
  await pill(page, 0).click();
  await expect(pill(page, 0)).not.toHaveText(first!);
  await expect(page.locator(".field-row", { hasText: "added" })).toHaveCount(0);
  await expect(page.getByTestId("delta")).toBeVisible();
});

test("an example with a skill added is still the example, until kept", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: "Keep these as mine" })).toHaveCount(0);
  await pill(page, 0).click();
  const heading = page.getByRole("heading", { name: /^Example, with .+ added$/ });
  await expect(heading).toBeVisible();
  await expect(page.getByRole("button", { name: "Start with mine" })).toBeVisible();
  const said = await heading.textContent();
  await page.reload();
  await expect(page.getByRole("heading", { name: said! })).toBeVisible();
  await page.getByRole("button", { name: "Keep these as mine" }).click();
  await expect(page.getByRole("heading", { name: "Your skills", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start with mine" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your skills", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(7);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("rows take the full width under a head that keeps the line and the pile", async ({
    page,
  }) => {
    await open(page);
    const stage = (await page.locator(".stage").boundingBox())!;
    const first = (await page.locator(".field-row").first().boundingBox())!;
    expect(first.width).toBeCloseTo(stage.width, 0);
    // a row's dots end at the right edge
    const bar = (await page.locator('[data-dots="row0"]').boundingBox())!;
    expect(bar.x + bar.width).toBeCloseTo(stage.x + stage.width, 0);
    const pile = page.locator("[data-phone-pile]");
    await expect(pile).toHaveAttribute("data-dots-drawn", String(await count(page)));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    for (const part of [pile, over(page), page.locator(".head-short")]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    expect((await page.locator(".head-over").boundingBox())!.y).toBeCloseTo(0, 0);
  });
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a row's link is by its button, its dots end at the line, the key sits on the rows", async ({
    page,
  }) => {
    await open(page);
    const line = (await page.locator("[data-line]").boundingBox())!;
    for (const row of await page.locator(".field-row").all()) {
      const button = (await row.locator(".field-pill").boundingBox())!;
      const link = (await row.locator(".field-see").boundingBox())!;
      expect(link.x - (button.x + button.width)).toBeLessThanOrEqual(12);
      const bar = (await row.locator("[data-dots]").boundingBox())!;
      expect(line.x + line.width - (bar.x + bar.width)).toBeLessThanOrEqual(14);
      // a run: at least as long as it is tall
      expect(bar.width).toBeGreaterThan(bar.height);
    }
    const key = page.locator(".field-how [role=status]");
    await expect(key).toHaveCSS("text-align", /left|start/);
    await expect(key).toHaveCSS("font-size", "14px");
    const words = (await key.boundingBox())!;
    const first = (await page.locator(".field-row").first().boundingBox())!;
    expect(words.x).toBeCloseTo(first.x, 0);
    expect(first.y - (words.y + words.height)).toBeLessThanOrEqual(8);
  });

  test("further away is quieter, and ads without a score stand apart from it", async ({ page }) => {
    await open(page);
    const further = page.getByRole("region", { name: /^Further away/ });
    const none = page.getByRole("region", { name: "No score" });
    await expect(further.locator('[data-metric="ads.unscored"]')).toHaveCount(0);
    await expect(none.locator('[data-metric="ads.unscored"]')).toBeVisible();
    await expect(none).toHaveCSS("border-top-width", "1px");
    const colour = (name: string) =>
      page.getByRole("heading", { name }).evaluate((e) => getComputedStyle(e).color);
    expect(await colour("Further away smaller dots")).not.toBe(await colour("One skill away"));
  });

  test("the best row is marked by its badge alone, and starters read in full ink", async ({
    page,
  }) => {
    await open(page);
    await expect(pill(page, 0)).toContainText("best");
    await expect(pill(page, 0)).toHaveCSS("border-top-width", "1px");
    await page.getByRole("button", { name: "Start with mine" }).click();
    const chip = page
      .getByRole("list", { name: /asked for most/ })
      .getByRole("button")
      .first();
    const ink = await page.locator("h1").evaluate((e) => getComputedStyle(e).color);
    await expect(chip).toHaveCSS("color", ink);
  });

  test("tabbing to the dots rings them from outside and leaves the page where it is", async ({
    page,
  }) => {
    await open(page);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await dots(page).evaluate((e) => e === document.activeElement)) break;
    }
    await expect(dots(page)).toBeFocused();
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const ring = await page.locator(".stage").evaluate((stage) => {
      const style = getComputedStyle(stage, "::after");
      return [style.borderTopWidth, style.left];
    });
    expect(ring).toEqual(["3px", "-8px"]);
  });

  test("the list behind a row says both matches in words, left of the line", async ({ page }) => {
    await open(page);
    const name = (await pill(page, 0).textContent())!.replace(/^\+Add |best$/g, "");
    await page.locator(".field-see").first().click();
    const dialog = page.getByRole("dialog");
    const link = dialog.getByRole("link").first();
    await expect(link).toContainText(/\d+% now, \d+% with /);
    await expect(link).toContainText(`with ${name}`);
    await expect(link).not.toContainText(/\d of \d/);
    const box = (await dialog.boundingBox())!;
    const line = (await page.locator("[data-line]").boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(line.x + line.width + 1);
    await expect(over(page)).toBeInViewport({ ratio: 1 });
  });
});

test.describe("on a slow phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  // the head is in the page's flow and only sticks: it has no way to reach the header
  test("the head never lies over the header, also at the top while dots fly", async ({
    page,
    browserName,
  }) => {
    if (browserName === "chromium") {
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    }
    await open(page);
    // far enough down for the head to be stuck, then a row is taken
    await pill(page, 3).evaluate((e) => e.scrollIntoView({ block: "center" }));
    await pill(page, 3).tap();
    await expect(dots(page)).toHaveAttribute("data-flight", "flying");
    // to the top and looked at in one step: no frame is given for anything to catch up
    const covered = await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      const header = document.querySelector("header")!;
      return [...header.querySelectorAll("a")].filter((link) => {
        const box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return !header.contains(hit);
      }).length;
    });
    expect(covered).toBe(0);
    const [header, head] = await Promise.all([
      page.locator("header").first().boundingBox(),
      page.locator(".head-over").boundingBox(),
    ]);
    expect(head!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
    expect(await page.locator(".head-over").evaluate((e) => getComputedStyle(e).position)).toBe(
      "sticky",
    );
  });
});
