/** Shared by the browser tests and verify:layout. */
import type { BrowserContext, Page } from "@playwright/test";

type Setup = (context: BrowserContext) => Promise<unknown>;
const setups = new WeakMap<BrowserContext, Setup[]>();

/** Set up this context, and each one that `freshPage` later puts in its place. */
export async function inEveryContext(context: BrowserContext, setup: Setup) {
  setups.set(context, [...(setups.get(context) ?? []), setup]);
  await setup(context);
}

const abortFont = (target: Page | BrowserContext) =>
  target.route(/\.woff2?($|\?)/, (route) => route.abort());

/** The page as it is seen when the web font does not arrive: the fallback font's metrics. */
export const blockWebFont = (target: Page | BrowserContext) =>
  "newPage" in target ? inEveryContext(target, abortFont) : abortFont(target);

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
 * A page in a new context, in place of `page`, whose context closes: use it before each further
 * load of a test that loads in a loop. Playwright's WebKit can crash its own network process when
 * one context loads page after page, even in new pages (see the README's known faults). The new
 * context has the test's options, the viewport of `page` and what `inEveryContext` set up;
 * storage and cookies start empty.
 */
export async function freshPage(page: Page): Promise<Page> {
  const old = page.context();
  const context = await old.browser()!.newContext();
  for (const setup of setups.get(old) ?? []) await inEveryContext(context, setup);
  const next = await context.newPage();
  const size = page.viewportSize();
  if (size) await next.setViewportSize(size);
  await old.close();
  return next;
}
