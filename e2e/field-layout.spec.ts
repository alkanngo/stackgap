import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { embedded } from "./field-helpers";
import { freshPage, wideFallback, inEveryContext } from "./pages";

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
    const lines: { node: Node; text: string; owner: Element; box: DOMRect }[] = [];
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
      for (let box of range.getClientRects()) {
        // words cut short by their box are not printed past it
        for (let e: Element | null = owner; e; e = e.parentElement) {
          if (getComputedStyle(e).overflowX === "visible") continue;
          const clip = e.getBoundingClientRect();
          const left = Math.max(box.left, clip.left);
          box = new DOMRect(left, box.top, Math.min(box.right, clip.right) - left, box.height);
        }
        // nothing narrower than a letter, and nothing hidden
        if (box.width > 2 && shows(owner)) {
          lines.push({ node, text: node.textContent!.trim().slice(0, 30), owner, box });
        }
      }
    }
    const found: string[] = [];
    lines.forEach((a, i) => {
      for (const b of lines.slice(i + 1)) {
        // two pieces of one line of text may share a pixel or two
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        // a line cut short comes as several boxes of the one text, which lie on each other
        if (x > 2 && y > 3 && a.node !== b.node) found.push(`"${a.text}" on "${b.text}"`);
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
      if (font === "the font blocked") await wideFallback(page);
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

    test("each group of dots keeps to its words, and the nearest to the line", async ({
      page: opened,
      context,
    }) => {
      await inEveryContext(context, embedded);
      let page = opened;
      // turned: each group starts where its words do, its rows run the width of the line
      for (const width of [390, 768]) {
        await page.setViewportSize({ width, height: 900 });
        page = await freshPage(page);
        await page.goto("/");
        await page.locator('[data-flight="landed"]').waitFor();
        const found = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(".stage canvas")!;
          const origin = canvas.getBoundingClientRect();
          const scale = canvas.width / origin.width;
          const line = document.querySelector("[data-line-across]")!.getBoundingClientRect();
          // those without a score are named by a sentence of their own
          const heads = [...document.querySelectorAll<HTMLElement>(".group-count, .far-all p")]
            .filter((e) => e.checkVisibility())
            .map((e) => e.getBoundingClientRect())
            .sort((a, b) => a.top - b.top);
          return ["one", "two", "more", "unscored"].map((key) => {
            const box = document.querySelector(`[data-dots="${key}"]`)!.getBoundingClientRect();
            const w = Math.round(box.width * scale);
            const h = Math.round(box.height * scale);
            const { data } = canvas
              .getContext("2d")!
              .getImageData(
                Math.round((box.left - origin.left) * scale),
                Math.round((box.top - origin.top) * scale),
                w,
                h,
              );
            let [left, right, top] = [w, 0, h];
            for (let i = 3; i < data.length; i += 4) {
              if (data[i]! <= 60) continue;
              const at = (i - 3) / 4;
              left = Math.min(left, at % w);
              right = Math.max(right, at % w);
              top = Math.min(top, Math.floor(at / w));
            }
            const head = heads.filter((e) => e.bottom <= box.top + 1).at(-1)!;
            return {
              left: box.left + left / scale - head.left,
              right: line.right - (box.left + (right + 1) / scale),
              under: box.top + top / scale - head.bottom,
              fromLine: head.top - line.bottom,
            };
          });
        });
        for (const [at, group] of found.entries()) {
          const where = `${width}: ${JSON.stringify(found)}`;
          expect(Math.abs(group.left), where).toBeLessThanOrEqual(4);
          expect(Math.abs(group.right), where).toBeLessThanOrEqual(14);
          expect(group.under, where).toBeGreaterThanOrEqual(0);
          expect(group.under, where).toBeLessThanOrEqual(8);
          // the nearest group stands against the line
          if (at === 0) {
            expect(group.fromLine, where).toBeGreaterThanOrEqual(0);
            expect(group.fromLine, where).toBeLessThanOrEqual(16);
          }
        }
      }
      for (const width of [1440]) {
        await page.setViewportSize({ width, height: 900 });
        page = await freshPage(page);
        await page.goto("/");
        await page.locator('[data-flight="landed"]').waitFor();
        const found = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(".stage canvas")!;
          const origin = canvas.getBoundingClientRect();
          const scale = canvas.width / origin.width;
          const box = document.querySelector('[data-dots="mass"]')!.getBoundingClientRect();
          const w = Math.round(box.width * scale);
          const { data } = canvas
            .getContext("2d")!
            .getImageData(
              Math.round((box.left - origin.left) * scale),
              Math.round((box.top - origin.top) * scale),
              w,
              Math.round(box.height * scale),
            );
          // the columns of pixels that hold ink
          const inked = [...Array(w).keys()].filter((x) => {
            for (let i = x * 4 + 3; i < data.length; i += w * 4) if (data[i]! > 60) return true;
            return false;
          });
          const ends = [...document.querySelectorAll<HTMLElement>(".group-label")]
            .filter((e) => e.checkVisibility())
            .map((e) => e.getBoundingClientRect().right);
          const at = inked.map((x) => box.left + (x + 1) / scale);
          return {
            // from each group's words to the last dot under them
            gaps: ends.map((end) => end - Math.max(...at.filter((x) => x <= end + 3))),
            line: document.querySelector("[data-line]")!.getBoundingClientRect().right - at.at(-1)!,
          };
        });
        expect(found.gaps).toHaveLength(3);
        for (const gap of found.gaps) {
          expect(Math.abs(gap), `${width}: ${JSON.stringify(found)}`).toBeLessThanOrEqual(4);
        }
        // a gutter and the line itself
        expect(found.line, `${width}`).toBeLessThanOrEqual(16);
      }
    });
  });
}

/*
 * The day's numbers change, and with them how wide a head or the total is: the widest that the
 * stock of ads could give must keep the page whole, in the fallback font too.
 */
for (const [name, skills] of Object.entries(STACKS)) {
  for (const font of ["its own font", "the font blocked"]) {
    test(`four-digit numbers keep their places, with ${name} and ${font}`, async ({
      page: opened,
    }) => {
      let page = opened;
      for (const width of [320, 360, 390]) {
        page = await freshPage(page);
        if (font === "the font blocked") await wideFallback(page);
        if (skills) {
          await page.addInitScript(
            (s) =>
              localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills: s })),
            skills,
          );
        }
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/");
        await page.locator('[data-flight="landed"]').waitFor();
        await page.evaluate(() => {
          const write = (selector: string, numbers: string[]) =>
            document.querySelectorAll(selector).forEach((e, i) => {
              const figure = e.querySelector("[data-metric], [data-number-source]") ?? e;
              figure.textContent = numbers[i % numbers.length]!;
            });
          write(".group-count", ["4,888", "4,888", "1,888"]);
          // the total's size follows its length, as the page sets it
          document.querySelector<HTMLElement>(".reach-total")?.style.setProperty("--chars", "5");
          write(".reach-total [data-metric]", ["4,888"]);
        });
        await expect
          .poll(() =>
            page.evaluate(() => {
              const found: string[] = [];
              const wide = document.documentElement.scrollWidth - window.innerWidth;
              if (wide > 0) found.push(`${wide}px sideways`);
              const words = [...document.querySelectorAll(".group-label")]
                .filter((e) => e.checkVisibility())
                .map((label) => {
                  // the words' own boxes: a link's box is a finger high, and reaches past them
                  const texts = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
                  const rects: DOMRect[] = [];
                  while (texts.nextNode()) {
                    const range = document.createRange();
                    range.selectNodeContents(texts.currentNode);
                    rects.push(...[...range.getClientRects()].filter((r) => r.width > 0));
                  }
                  return rects;
                });
              for (let i = 1; i < words.length; i++) {
                // side by side, or one under the other on a narrow screen
                const [a, b] = [words[i - 1]!, words[i]!];
                const edge = (of: DOMRect[], side: "left" | "right" | "top" | "bottom") =>
                  (side === "left" || side === "top" ? Math.min : Math.max)(
                    ...of.map((r) => r[side]),
                  );
                const air = Math.max(
                  edge(b, "left") - edge(a, "right"),
                  edge(a, "left") - edge(b, "right"),
                  edge(b, "top") - edge(a, "bottom"),
                  edge(a, "top") - edge(b, "bottom"),
                );
                if (air < 2) found.push(`heads ${air.toFixed(1)}px apart`);
              }
              return found;
            }),
          )
          .toEqual([]);
      }
    });
  }
}
