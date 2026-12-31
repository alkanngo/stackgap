/** Every dot a visitor may want to press is pressed on the dot itself, whatever stands near it. */
import type { Page } from "@playwright/test";
import { open } from "./field-helpers";
import { expect } from "./fixtures";

export const STACKS_TAPPED = {
  "the example": null,
  "a stack with no match": ["cobol"],
  "a big stack": [
    "python",
    "linux",
    "test-automation",
    "machine-learning",
    "ci-cd",
    "java",
    "kubernetes",
    "javascript",
    "embedded-systems",
    "agile",
    "docker",
    "git",
  ],
};

type Spot = { x: number; y: number; group: number };

/**
 * The dots of the matches and of the ads one skill away, and the two first rows of the farther
 * groups, where rings stand: in the page's own places.
 */
const spots = (page: Page) =>
  page.locator("[data-field] canvas").evaluate((canvas) => {
    const { dots } = (
      canvas as HTMLCanvasElement & { drawn: () => { dots: (Spot & { r: number })[] } }
    ).drawn();
    const from = canvas.getBoundingClientRect();
    return [-1, 0, 1, 2].flatMap((group) => {
      const of = dots.filter((dot) => dot.group === group && dot.r > 0);
      const rows = [...new Set(of.map((dot) => Math.round(dot.y)))].sort((a, b) => a - b);
      const kept = group < 1 ? rows : rows.slice(0, 2);
      return of
        .filter((dot) => kept.includes(Math.round(dot.y)))
        .map((dot) => ({ x: from.left + dot.x + scrollX, y: from.top + dot.y + scrollY, group }));
    });
  });

/** The first, the middle and the last of each row. */
function sampled(all: Spot[]) {
  const rows = new Map<string, Spot[]>();
  for (const spot of all) {
    const key = `${spot.group} ${Math.round(spot.y)}`;
    rows.set(key, [...(rows.get(key) ?? []), spot]);
  }
  return [...rows.values()].flatMap((row) => {
    row.sort((a, b) => a.x - b.x);
    return [...new Set([row[0]!, row[row.length >> 1]!, row.at(-1)!])];
  });
}

/** Puts a place of the page mid-screen and says where on the screen it then is. */
const inSight = (page: Page, spot: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    scrollTo({ top: y - innerHeight / 2, behavior: "instant" });
    return { x: x - scrollX, y: y - scrollY };
  }, spot);

const PRESS_APART = 250;

export async function dotsTake(
  page: Page,
  skills: string[] | null,
  press: (x: number, y: number) => Promise<void>,
  /** Where there are many rows to press, one test takes every nth of the presses. */
  [part, parts]: [number, number] = [0, 1],
) {
  // a press that ends in the error page looks like a lost press: say what was thrown
  page.on("console", (m) => m.type() === "error" && console.log(`page error: ${m.text()}`));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, skills ? `/?skills=${skills.join(",")}` : "/");
  const all = await spots(page);
  expect(all.length).toBeGreaterThan(0);

  // what lies on top at each dot is the field, which takes the press for the dot
  const covered = await page.evaluate((all) => {
    return all.flatMap(({ x, y, group }) => {
      scrollTo({ top: y - innerHeight / 2, behavior: "instant" });
      const top = document.elementFromPoint(x - scrollX, y - scrollY);
      return top?.closest("[data-field]") ? [] : [`${group}: ${top?.textContent?.slice(0, 30)}`];
    });
  }, all);
  expect([...new Set(covered)]).toEqual([]);

  // Each sheet or list opened and closed is two history calls, and WebKit throws "Attempt to use
  // history.replaceState() more than 100 times per 10 seconds". No person presses that fast, so
  // two presses are never less than PRESS_APART apart.
  let pressed = 0;
  const paced = async (x: number, y: number) => {
    const early = PRESS_APART - (Date.now() - pressed);
    if (early > 0) await page.waitForTimeout(early);
    pressed = Date.now();
    await press(x, y);
  };

  const sheet = page.getByRole("region", { name: "Selected ad" });
  for (const spot of sampled(all).filter((_, i) => i % parts === part)) {
    const at = await inSight(page, spot);
    await paced(at.x, at.y);
    await expect(sheet, `group ${spot.group} at ${Math.round(spot.x)}`).toBeVisible();
    // the sheet takes the focus a frame after it is shown, and Escape is its own key
    await expect(sheet).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }

  // and the words over a group still open its list
  if (part > 0) return;
  const words = page.locator(".group-open:visible .group-words");
  for (let i = 0; i < (await words.count()); i++) {
    const box = (await words.nth(i).boundingBox())!;
    const scrolled = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    const at = await inSight(page, {
      x: box.x + scrolled.x + box.width / 2,
      y: box.y + scrolled.y + box.height / 2,
    });
    await paced(at.x, at.y);
    const list = page.getByRole("dialog");
    await expect(list).toBeVisible();
    await list.getByRole("button", { name: "Close" }).click();
    await expect(list).toBeHidden();
  }
}
