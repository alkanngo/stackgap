import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { adding } from "./field-helpers";

/* Skills with long names, as a visitor's saved stack: the tallest a list of chips gets. */
const LONG = [
  "infrastructure-as-code",
  "embedded-systems",
  "test-automation",
  "machine-learning",
  "active-directory",
  "microsoft-365",
  "generative-ai",
  "observability",
  "virtualisation",
  "kubernetes",
  "postgresql",
  "powershell",
];

const dots = (page: Page) => page.getByRole("application");

/** What is wrong with the chips on screen, one line per fault. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const chips = [...document.querySelectorAll<HTMLElement>(".chips button")].filter((chip) =>
      chip.checkVisibility(),
    );
    const canvas = document.querySelector("canvas")!;
    const pixels = canvas.getContext("2d")!;
    const found: string[] = [];
    for (const chip of chips) {
      const name = chip.textContent!;
      // on a phone the chips are one row that scrolls sideways: whole once it is its turn
      chip.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = chip.getBoundingClientRect();
      const box = canvas.getBoundingClientRect();
      const scale = canvas.width / box.width;
      for (let e = chip.parentElement; e && e !== document.body; e = e.parentElement) {
        if (getComputedStyle(e).overflow === "visible") continue;
        const o = e.getBoundingClientRect();
        if (r.top < o.top || r.bottom > o.bottom || r.left < o.left || r.right > o.right) {
          found.push(`${name} is clipped`);
        }
      }
      // no words of the field, and no dot of it, under a chip
      for (const other of document.querySelectorAll(".field-row, .group-label, .goal p")) {
        const o = other.getBoundingClientRect();
        if (r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) {
          found.push(`${name} overlaps ${other.textContent}`);
        }
      }
      const left = Math.max(r.left, box.left);
      const top = Math.max(r.top, box.top);
      const width = Math.min(r.right, box.right) - left;
      const height = Math.min(r.bottom, box.bottom) - top;
      if (width >= 1 && height >= 1) {
        const data = pixels.getImageData(
          (left - box.left) * scale,
          (top - box.top) * scale,
          width * scale,
          height * scale,
        ).data;
        if (data.some((value, i) => i % 4 === 3 && value > 0)) found.push(`${name} covers dots`);
      }
      chip.scrollIntoView({ block: "center" });
      const at = chip.getBoundingClientRect();
      const hit = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
      if (!chip.contains(hit)) found.push(`${name} is covered`);
      window.scrollTo(0, 0);
    }
    return found;
  });

for (const [width, height] of [
  [390, 844],
  [1024, 768],
  [1440, 900],
] as const) {
  test.describe(`at ${width}`, () => {
    test.use({ viewport: { width, height } });

    for (const count of [7, 12]) {
      test(`${count} skills: every chip is whole and clear of the field`, async ({ page }) => {
        // one fewer than asked for, and the last one added by hand, with the dots in flight
        await page.addInitScript(
          (skills) => {
            if (!localStorage.getItem("stackgap:simulator:v1")) {
              localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills }));
            }
          },
          LONG.slice(0, count - 1),
        );
        await page.goto("/");
        await expect(dots(page)).toHaveAttribute("data-flight", "landed");
        const search = await adding(page);
        await search.fill(LONG[count - 1]!);
        await search.press("Enter");
        await expect(page.locator(".chips li[data-chip] button")).toHaveCount(count);
        await expect(dots(page)).toHaveAttribute("data-flight", "landed");
        await page.keyboard.press("Escape");
        if (await search.isVisible()) await search.blur();
        await expect.poll(() => faults(page)).toEqual([]);
        // all of them, none folded away behind a count
        await expect(page.locator(".chips li[data-chip]:visible")).toHaveCount(count);
        // on a phone in one row, with what adds one always in sight at its end
        if (width < 640) {
          const rows = await page
            .locator(".chips li[data-chip]")
            .evaluateAll((all) => new Set(all.map((li) => li.getBoundingClientRect().top)).size);
          expect(rows).toBe(1);
          const add = page.getByRole("button", { name: "Add a skill" });
          await expect(add).toBeInViewport({ ratio: 1 });
          const [button, chip] = await Promise.all(
            [add, page.locator(".chips li[data-chip]").first()].map(async (part) => {
              const box = (await part.boundingBox())!;
              return box.y + box.height / 2;
            }),
          );
          // at the row's end, not under it
          expect(Math.abs(button! - chip!)).toBeLessThan(2);
        }
        await expect(page.getByRole("button", { name: /\bmore$/ })).toHaveCount(0);

        // and each row's words keep off the edges of its box
        const tight = await page.locator(".field-row").evaluateAll((all) =>
          all.flatMap((row) => {
            const box = row.getBoundingClientRect();
            const words = [...row.querySelectorAll("button > span:not(.next-bar)")].map((span) =>
              span.getBoundingClientRect(),
            );
            const air = Math.min(
              ...words.map((w) => w.top - box.top),
              ...words.map((w) => box.bottom - w.bottom),
            );
            // the bar under the words is no word, and lies under all of them
            const bar = row.querySelector(".next-bar")?.getBoundingClientRect();
            if (bar && words.some((w) => w.bottom > bar.top + 1)) {
              return [`${row.textContent} has words on its bar`];
            }
            return air < 4 ? [`${row.textContent} has ${air}px`] : [];
          }),
        );
        expect(tight).toEqual([]);
      });
    }
  });
}
