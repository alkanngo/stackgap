/** The server's HTML is painted where the scripts will leave it: nothing jumps when they come. */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { wideFallback } from "./pages";

const boxes = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [
        "h1",
        ".cv-box",
        ".field-region",
        ".skills > .chips",
        ".on-field",
        '[aria-label="Best matches"] ul, ul[aria-label="Best matches"]',
      ].map((selector) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        // the field is as high as its dots make it, most of it under the fold: its place counts
        const sides = [box.x, box.y, box.width, ...(selector === ".on-field" ? [] : [box.height])];
        return [selector, sides.map(Math.round)];
      }),
    ),
  );

const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

for (const [width, height] of [
  [390, 844],
  [1440, 823],
] as const) {
  test(`a first visit does not move when the scripts take over, at ${width}`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width, height });
    // Chromium adds up its layout shifts; WebKit has no such entry, and has the boxes alone
    await page.addInitScript(() => {
      const seen = window as unknown as { shifted: number };
      seen.shifted = 0;
      if (!PerformanceObserver.supportedEntryTypes.includes("layout-shift")) return;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          seen.shifted += (entry as PerformanceEntry & { value: number }).value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    // the scripts are held until the server's page has been painted and measured
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByRole("list", { name: "Best matches" })).toBeVisible();
    // not fonts.ready: WebKit keeps it until the load event, which waits for the scripts
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
    await painted(page);
    const before = await boxes(page);
    release();
    // the chips are folded and the dots drawn
    await expect(page.locator(".chips[data-unfolded]")).toHaveCount(0);
    await expect.poll(() => page.locator(".stage").getAttribute("style")).toContain("--h-");
    await page.waitForLoadState("networkidle");
    await painted(page);
    const after = await boxes(page);
    for (const [selector, box] of Object.entries(after)) {
      for (const [at, value] of box.entries()) {
        expect
          .soft(
            Math.abs(value - before[selector]![at]!),
            `${selector} ${before[selector]} > ${box}`,
          )
          .toBeLessThanOrEqual(2);
      }
    }
    if (browserName === "chromium") {
      const shifted = await page.evaluate(() => (window as unknown as { shifted: number }).shifted);
      expect(shifted).toBeLessThan(0.02);
    }
  });
}

/** The match rule beside "See which ads", in the widest font the page has to stand. */
for (const [count, skills] of [
  [1, ["python"]],
  [
    12,
    [
      ...["python", "postgresql", "docker", "aws", "kubernetes", "react"],
      ...["typescript", "go", "java", "sql", "git", "linux"],
    ],
  ],
] as const) {
  test(`the match rule keeps off "See which ads", with ${count} of one's own`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await wideFallback(page);
    await page.addInitScript(
      (saved) => localStorage.setItem("stackgap:simulator:v1", saved),
      JSON.stringify({ v: 1, skills }),
    );
    await page.goto("/");
    const see = page.getByRole("button", { name: "See which ads" });
    await expect(see).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const button = document.querySelector(".next .field-see")!.getBoundingClientRect();
          const words = document.createRange();
          words.selectNodeContents(document.querySelector(".next-rule")!);
          // every line of the words, which may run out of the box they are given
          return [...words.getClientRects()].filter(
            (line) =>
              line.left < button.right &&
              line.right > button.left &&
              line.top < button.bottom &&
              line.bottom > button.top,
          ).length;
        }),
      )
      .toBe(0);
  });
}
