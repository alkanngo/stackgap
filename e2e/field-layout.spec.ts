import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const WIDTHS = [320, 360, 390, 480, 640, 768, 900, 1024, 1280, 1440, 1920];
const LONG_STACK = [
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
];
const STACKS = { "the example skills": null, "one skill": ["python"], "twelve skills": LONG_STACK };

/**
 * Words lying on other words, and words with a dot under them. Reads every line of text of the
 * field and the canvas behind it.
 */
const faults = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
    const from = canvas.getBoundingClientRect();
    const scale = canvas.width / from.width;
    const { data, width, height } = canvas
      .getContext("2d")!
      .getImageData(0, 0, canvas.width, canvas.height);
    // words clipped to a pixel are only for those who cannot see the page
    const shows = (element: Element): boolean => {
      for (let e: Element | null = element; e; e = e.parentElement) {
        const { width, height } = e.getBoundingClientRect();
        if (width <= 1 && height <= 1) return false;
      }
      return element.checkVisibility();
    };
    const lines: { text: string; owner: Element; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(
      document.querySelector(".stage")!,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const owner = node.parentElement!;
      if (!node.textContent!.trim()) continue;
      if (owner.closest(".sr-only, [data-testid=dot-note], option, [role=listbox]")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        // nothing narrower than a letter, and nothing hidden
        if (box.width > 2 && shows(owner)) {
          lines.push({ text: node.textContent!.trim().slice(0, 30), owner, box });
        }
      }
    }
    const found: string[] = [];
    lines.forEach((a, i) => {
      for (const b of lines.slice(i + 1)) {
        // two pieces of one line of text may share a pixel or two
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (x > 2 && y > 3) found.push(`"${a.text}" on "${b.text}"`);
      }
      const [left, top, right, bottom] = [
        (a.box.left - from.left) * scale,
        (a.box.top - from.top + 1) * scale,
        (a.box.right - from.left) * scale,
        (a.box.bottom - from.top - 1) * scale,
      ].map(Math.round) as [number, number, number, number];
      for (let y = Math.max(0, top); y < Math.min(height, bottom); y++) {
        for (let x = Math.max(0, left); x < Math.min(width, right); x++) {
          if (data[(y * width + x) * 4 + 3]! > 0) {
            found.push(`a dot on "${a.text}"`);
            return;
          }
        }
      }
    });
    if (document.documentElement.scrollWidth > window.innerWidth) found.push("scrolls sideways");
    return found.slice(0, 8);
  });

async function check(page: Page, what: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 640 ? 800 : 900 });
    await expect
      .poll(() => faults(page), { message: `${what} at ${width}`, timeout: 4000 })
      .toEqual([]);
  }
}

test.use({ reducedMotion: "reduce" });

for (const [name, skills] of Object.entries(STACKS)) {
  for (const font of ["its own font", "the font blocked"]) {
    test(`no words are printed over, with ${name} and ${font}`, async ({ page }) => {
      test.slow();
      if (font === "the font blocked") await page.route("**/*.woff2", (route) => route.abort());
      if (skills) {
        await page.addInitScript(
          (s) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills: s })),
          skills,
        );
      }
      await page.goto("/");
      await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
      await check(page, "as it opens");
      await page.locator(".field-pill").first().click();
      await check(page, "after adding a skill");
    });
  }
}

for (const dpr of [1, 2]) {
  test.describe(`at ${dpr} device pixels per pixel`, () => {
    test.use({ deviceScaleFactor: dpr });

    test("a mass of dots starts at its label's edge and fills its column", async ({ page }) => {
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        await page.locator('[data-flight="landed"]').waitFor();
        const masses = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(".stage canvas")!;
          const ctx = canvas.getContext("2d")!;
          const origin = canvas.getBoundingClientRect();
          const scale = canvas.width / origin.width;
          return [...document.querySelectorAll<HTMLElement>(".dots-mass")].map((box) => {
            const at = box.getBoundingClientRect();
            const label = box.previousElementSibling!.getBoundingClientRect();
            const column = box.parentElement!;
            const style = getComputedStyle(column);
            const frame = column.getBoundingClientRect();
            const left = frame.left + parseFloat(style.paddingLeft);
            const right =
              frame.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
            const start = getComputedStyle(box.previousElementSibling!).textAlign !== "right";
            const w = Math.round(at.width * scale);
            const { data } = ctx.getImageData(
              Math.round((at.left - origin.left) * scale),
              Math.round((at.top - origin.top) * scale),
              w,
              Math.round(at.height * scale),
            );
            // the columns of pixels that hold ink
            const inked = [...Array(w).keys()].filter((x) => {
              for (let i = x * 4 + 3; i < data.length; i += w * 4) if (data[i]! > 60) return true;
              return false;
            });
            const starts = inked.filter((x, i) => i === 0 || inked[i - 1] !== x - 1);
            const pitch = (starts[1]! - starts[0]!) / scale;
            const first = at.left + inked[0]! / scale;
            const last = at.left + (inked.at(-1)! + 1) / scale;
            return {
              group: box.dataset.dots,
              edge: start ? first - label.left : label.right - last,
              rest: start ? right - last : first - left,
              pitch,
            };
          });
        });
        expect(masses.map((m) => m.group)).toEqual(["one", "two", "more", "unscored"]);
        for (const m of masses) {
          const where = `${m.group} at ${width}: ${JSON.stringify(m)}`;
          // to a hundredth: the boxes of a flexible grid are not whole numbers
          expect(Math.round(Math.abs(m.edge) * 100) / 100, where).toBeLessThanOrEqual(1);
          expect(m.rest, where).toBeLessThan(m.pitch + 1 / dpr);
        }
      }
    });
  });
}
