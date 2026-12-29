/**
 * The server can only count for the example stack. A visitor with a stack of their own must not be
 * painted a figure or a chip of it while scripts and data are still on their way.
 */
import { expect, test, type Page } from "@playwright/test";

/** Every frame's visible total and chips, and in Chromium every layout shift. */
function watch() {
  const seen = { frames: new Set<string>(), shift: 0 };
  Object.assign(window, { seen });
  const visible = (selector: string) =>
    [...document.querySelectorAll(selector)]
      .filter((e) => e.checkVisibility({ visibilityProperty: true }))
      .map((e) => e.textContent!.trim());
  const look = () => {
    seen.frames.add(
      JSON.stringify([visible(".reach-total [data-metric]"), visible(".skills li[data-chip]")]),
    );
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  if (PerformanceObserver.supportedEntryTypes.includes("layout-shift"))
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        seen.shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
}

const seen = (page: Page) =>
  page.evaluate(() => {
    const { frames, shift } = (
      window as unknown as { seen: { frames: Set<string>; shift: number } }
    ).seen;
    return {
      frames: [...frames].map((f) => JSON.parse(f) as [string[], string[]]),
      shift,
    };
  });

async function slow(page: Page) {
  for (const url of ["**/_next/static/**/*.js", "**/api/field"])
    await page.route(url, async (route) => {
      await new Promise((done) => setTimeout(done, 1200));
      await route.continue();
    });
}

const total = (page: Page) => page.locator(".reach-total [data-metric]");
const landed = (page: Page) =>
  expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed", {
    timeout: 15_000,
  });

for (const width of [390, 1440]) {
  test(`at ${width} a visitor with a stack is never painted the example's figures or chips`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    // what a first visit is shown
    await page.goto("/");
    await landed(page);
    const theirs = await total(page).textContent();
    const chips = await page.locator(".skills li[data-chip]").allTextContents();

    const exampleOnly = chips.filter((name) => !/^(Python|Linux)/.test(name));
    const context = await browser.newContext({ viewport: { width, height: 850 } });
    const own = await context.newPage();
    await own.addInitScript(() =>
      localStorage.setItem(
        "stackgap:simulator:v1",
        '{"v":1,"skills":["python","linux","kubernetes"]}',
      ),
    );
    await own.addInitScript(watch);
    await slow(own);
    await own.goto("/");
    await landed(own);
    await expect(total(own)).toBeVisible();
    const { frames, shift } = await seen(own);
    for (const [totals, shown] of frames) {
      expect(totals).not.toContain(theirs);
      expect(shown.filter((name) => exampleOnly.includes(name))).toEqual([]);
    }
    // the watch did see the page: their own three chips
    expect(frames.some(([, shown]) => shown.length === 3)).toBe(true);
    expect(shift).toBeLessThan(0.01);
    await context.close();
  });
}

test("a first visit has the example's figures from the first paint, scripts or not", async ({
  page,
  browser,
}) => {
  await page.addInitScript(watch);
  await slow(page);
  await page.goto("/");
  await expect(total(page)).toBeVisible();
  await expect(page.locator(".skills li[data-chip]").first()).toBeVisible();

  const context = await browser.newContext({ javaScriptEnabled: false });
  const bare = await context.newPage();
  await bare.goto("/");
  await expect(total(bare)).toBeVisible();
  await context.close();
});

test("coming from another page, the counts wait for the dots and the chips are one's own", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("stackgap:simulator:v1", '{"v":1,"skills":["python","linux"]}'),
  );
  await page.goto("/jobs");
  await expect(page.getByRole("status").filter({ hasText: /ads pass|ad passes/ })).toBeAttached();
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/field", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Field", exact: true }).click();
  await expect(page.locator(".skills li[data-chip]")).toHaveCount(2);
  await expect(total(page)).toBeHidden();
  release();
  await expect(total(page)).toBeVisible();
});
