/** Shared by the browser tests and verify:layout. */
import type { BrowserContext, Page } from "@playwright/test";

/** The page as it is seen when the web font does not arrive: the fallback font's metrics. */
export const blockWebFont = (target: Page | BrowserContext) =>
  target.route(/\.woff2?($|\?)/, (route) => route.abort());

/**
 * The web font blocked and every word set in a wide system font, whatever this machine would fall
 * back to by itself: the widest the page has to stand.
 */
export async function wideFallback(page: Page) {
  await blockWebFont(page);
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important }';
      document.head.append(style);
    }),
  );
}

/**
 * A new page in the same context, in place of `page`: use it before each further load of a test
 * that loads in a loop. Playwright's WebKit can crash its own network process when a page that
 * has loaded is navigated again (see the README's known faults).
 */
export async function freshPage(page: Page): Promise<Page> {
  const next = await page.context().newPage();
  const size = page.viewportSize();
  if (size) await next.setViewportSize(size);
  await page.close();
  return next;
}
