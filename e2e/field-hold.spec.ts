import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  chips,
  count,
  delta,
  dots,
  groups,
  open,
  over,
  pill,
  pills,
  adding,
  note,
  whose,
} from "./field-helpers";
import { EXAMPLE_SKILLS } from "../src/simulator/slice";

/** The words of the steps and of the links to the lists. */
const written = (page: Page) =>
  page.locator(".field-row .next-count, .field-see").allTextContents();
const name = async (page: Page, slot: number) =>
  (await pill(page, slot).locator(".next-name").textContent())!;

test("what is written changes once, at once, whether the step is taken or undone", async ({
  page,
}) => {
  await open(page);
  const before = await written(page);
  const heads = await groups(page);
  const skill = await name(page, 0);
  const total = await count(page);
  const promised = Number(await pill(page, 0).locator("[data-metric]").getAttribute("data-value"));
  await pill(page, 0).click();
  await expect(pill(page, 0)).toContainText(`${skill} added`);
  // counted anew at once, while the dots are still on their way, and then left alone
  await expect(dots(page)).toHaveAttribute("data-flight", "flying");
  // "See all" counts with the total; the heads over the groups count their dots as they leave and
  // arrive, which field-movement holds frame by frame
  const offered = (all: readonly string[]) => all.filter((t) => !t.startsWith("See"));
  const anew = offered(await written(page));
  expect(anew).not.toEqual(offered(before).slice(1));
  // the difference comes with the landing, not ahead of the total
  await expect(delta(page)).toHaveCount(0);
  // another step cannot be taken meanwhile
  await pill(page, 1).dispatchEvent("click");
  await expect(delta(page)).toHaveText(`+${promised}`);
  expect(await count(page)).toBe(total + promised);
  // nothing more changes with the landing
  expect(offered(await written(page))).toEqual(anew);
  expect(await groups(page)).not.toEqual(heads);
  await expect(chips(page)).toHaveCount(EXAMPLE_SKILLS.length + 1);
  await expect(pill(page, 0)).toContainText(`${skill} added`);
  // backwards too they are counted once, at once, and then left alone while the ads go back
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dots(page)).toHaveAttribute("data-flight", "flying");
  const undone = offered(await written(page));
  expect(undone).toEqual(offered(before));
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  expect(offered(await written(page))).toEqual(undone);
  expect(await groups(page)).toEqual(heads);
});

test("with reduced motion the new steps are there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const second = await pill(page, 1).textContent();
  await pill(page, 0).click();
  await expect(pill(page, 0)).toContainText("added");
  await expect(pill(page, 1)).not.toHaveText(second!);
  await expect(delta(page)).toBeVisible();
});

test("an example with a skill added is still the example, until kept", async ({ page }) => {
  await open(page);
  const title = whose(page);
  await expect(title).toHaveText("These are example skills.");
  await expect(page.getByRole("button", { name: "Keep this example" })).toBeVisible();
  await pill(page, 0).click();
  await expect(title).toHaveText("Example, edited");
  await expect(page.getByRole("button", { name: "Enter my skills" })).toBeVisible();
  const held = await chips(page).allTextContents();
  await page.reload();
  await expect(title).toHaveText("Example, edited");
  await expect(chips(page)).toHaveText(held);
  await page.getByRole("button", { name: "Keep this example" }).click();
  await expect(title).toHaveText("My skills");
  await expect(note(page)).toHaveText("Saved in this browser.", { useInnerText: true });
  await expect(page.getByRole("button", { name: "Enter my skills" })).toHaveCount(0);
  await page.reload();
  await expect(note(page)).toHaveText("Saved in this browser.", { useInnerText: true });
  await expect(chips(page)).toHaveCount(EXAMPLE_SKILLS.length + 1);
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("ads without a score stand apart under the mass, and say why", async ({ page }) => {
    await open(page);
    const none = page.locator(".far-all");
    await expect(none.locator('[data-metric="ads.unscored"]')).toBeVisible();
    await expect(none).toContainText("name fewer than two skills, so they have no score");
    const box = async (part: string) => (await page.locator(part).boundingBox())!;
    const own = await box(".far-all");
    const mass = await box('[data-dots="mass"]');
    const line = await box("[data-line]");
    expect(own.y).toBeGreaterThan(mass.y + mass.height);
    expect(own.x + own.width).toBeLessThanOrEqual(line.x + line.width + 1);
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
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const ring = await page.locator(".stage").evaluate((stage) => {
      const style = getComputedStyle(stage, "::after");
      return [style.borderTopWidth, style.left];
    });
    expect(ring).toEqual(["3px", "-8px"]);
  });

  test("the list behind a row says both matches in words, left of the line", async ({ page }) => {
    await open(page);
    const skill = await name(page, 0);
    await page.locator(".field-see").first().click();
    const dialog = page.getByRole("dialog");
    const link = dialog.getByRole("link").first();
    await expect(link).toContainText(/\d+% now, \d+% with /);
    await expect(link).toContainText(`with ${skill}`);
    await expect(link).not.toContainText(/\d of \d/);
    const box = (await dialog.boundingBox())!;
    const line = (await page.locator("[data-line]").boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(line.x + line.width + 1);
    await expect(over(page)).toBeInViewport({ ratio: 1 });
  });
});

test("the pressed button stays where it was: a second tap adds nothing", async ({ page }) => {
  await open(page);
  // wholly in the window first: the place is read before the press, and must not scroll by it
  await pill(page, 0).evaluate((e) => e.scrollIntoView({ block: "center" }));
  const at = (await pill(page, 0).boundingBox())!;
  await pill(page, 0).click();
  await expect(delta(page)).toBeVisible();
  const owned = await chips(page).count();
  // later than any guard against a double tap
  await page.waitForTimeout(800);
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(chips(page)).toHaveCount(owned);
  await expect(pill(page, 0)).toContainText("added");
  // another step of the row is taken in its own slot, and both say so
  await pill(page, 1).click();
  await expect(pill(page, 1)).toContainText("added");
  // the one before is an offer again: only the last step taken stands in its slot
  await expect(pills(page).filter({ hasText: /added/ })).toHaveCount(1);
  // the next action elsewhere ends it, and undo and redo do not bring an ended one back
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(pills(page).filter({ hasText: /added/ })).toHaveCount(0);
});

test("focus stays after a step taken with the keyboard: on the way to take it back", async ({
  page,
}) => {
  await open(page);
  await pill(page, 0).focus();
  await page.keyboard.press("Enter");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(pill(page, 0).getByRole("button")).toHaveCount(0);
  await expect(undo).toBeFocused();
  // still there when the dots are in and the row is ranked anew
  await expect(delta(page)).toBeVisible();
  await expect(undo).toBeFocused();
});

for (const [width, height] of [
  [390, 844],
  [768, 900],
  [1440, 900],
]) {
  test(`the list of skills to choose from is over everything, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width: width!, height: height! });
    await open(page);
    await (await adding(page)).fill("a");
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    // every point of it that is on the screen belongs to it
    const covered = await list.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const found: string[] = [];
      for (let y = box.top + 4; y < Math.min(box.bottom, innerHeight) - 4; y += 6) {
        for (let x = box.left + 4; x < box.right - 4; x += 12) {
          const hit = document.elementFromPoint(x, y)!;
          if (!element.contains(hit)) found.push(`${hit.className} at ${x},${y}`);
        }
      }
      return found.slice(0, 3);
    });
    expect(covered).toEqual([]);
  });
}

test("on a phone there is one undo in the tools, before and after a step", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toHaveCount(1);
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await pill(page, 0).click();
  await expect(delta(page)).toBeVisible();
  await expect(undo).toHaveCount(1);
  await expect(undo).toBeInViewport({ ratio: 1 });
});

for (const width of [1024, 1180, 1440]) {
  test(`no step breaks its count, and the row stays one row, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const whole = async () => {
      const tops = await pills(page).evaluateAll((all) =>
        all.map((e) => Math.round(e.getBoundingClientRect().top)),
      );
      expect(new Set(tops).size).toBe(1);
      for (const tally of await page.locator(".next-count").all()) {
        expect((await tally.boundingBox())!.height).toBeLessThanOrEqual(24);
      }
    };
    await whole();
    await pill(page, 0).click();
    await expect(delta(page)).toBeVisible();
    await whole();
  });
}
