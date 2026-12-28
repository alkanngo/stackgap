/** Looks for the four kinds of layout fault on the page as it stands. */
import type { Page } from "@playwright/test";
import {
  clipText,
  findOverlaps,
  height,
  samplePoints,
  TOLERANCE,
  toLineBox,
  width,
  type Box,
  type Run,
} from "./verify-layout-core";
import { collect, hitTest, inkUnder, type Probe } from "./verify-layout-probe";

export const KINDS = ["overlap", "covered", "cut", "overflow"] as const;

export interface Fault {
  kind: (typeof KINDS)[number];
  detail: string;
}

const show = (b: Box) =>
  `[${[b.left, b.top, b.right, b.bottom].map((n) => Math.round(n)).join(",")}]`;
const quote = (text: string) => JSON.stringify(text.length > 60 ? `${text.slice(0, 57)}...` : text);

/**
 * Lets the page be held still (window.layoutHeld): what loads on coming into view then does not,
 * so that the probe's own scrolling cannot grow an endless list under it. Counts fetches too.
 */
const HOLD = `{
  const Real = window.IntersectionObserver;
  window.IntersectionObserver = class extends Real {
    constructor(callback, options) {
      super((entries, observer) => window.layoutHeld || callback(entries, observer), options);
    }
  };
  const real = window.fetch;
  window.layoutPending = 0;
  window.fetch = (...args) => {
    window.layoutPending++;
    return real(...args).finally(() => window.layoutPending--);
  };
}`;

/** Must be called before the page is loaded. */
export const prepare = (page: Page) => page.addInitScript({ content: HOLD });

/** Until no fetch is pending and the page's height and text have been the same for 400 ms. */
async function waitQuiet(page: Page, timeout: number) {
  await page.evaluate("window.layoutQuiet = undefined");
  await page
    .waitForFunction(
      () => {
        const state = window as unknown as {
          layoutPending: number;
          layoutQuiet?: { signature: string; since: number };
        };
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let runs = 0;
        let length = 0;
        while (walker.nextNode()) {
          runs++;
          length += walker.currentNode.textContent!.length;
        }
        const signature = `${document.documentElement.scrollHeight} ${runs} ${length}`;
        const now = performance.now();
        if (state.layoutPending > 0 || state.layoutQuiet?.signature !== signature) {
          state.layoutQuiet = { signature, since: now };
          return false;
        }
        return now - state.layoutQuiet.since >= 400;
      },
      undefined,
      { polling: 100, timeout },
    )
    .catch((error: Error) => {
      throw new Error(`page never settled: ${page.url()} (${error.message.split("\n")[0]})`);
    });
}

const ATTEMPTS = 5;

/**
 * The faults of the page. A measurement counts only if the page was the same before and after
 * it; otherwise it is taken again, and a page that never holds still is an error, not a pass.
 */
export async function findFaults(page: Page, timeout = 30_000): Promise<Fault[]> {
  // tsx names inner functions through a helper that the page does not have
  await page.evaluate("globalThis.__name = (f) => f");
  await page.evaluate("window.layoutHeld = true");
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await waitQuiet(page, timeout);
    await page.evaluate(() => {
      scrollTo({ left: 0, top: 0, behavior: "instant" });
      const state = window as unknown as { layoutChanges: number; layoutWatch?: MutationObserver };
      state.layoutWatch?.disconnect();
      state.layoutChanges = 0;
      state.layoutWatch = new MutationObserver(
        (records) => (state.layoutChanges += records.length),
      );
      state.layoutWatch.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    const before = await page.evaluate(collect);
    const faults = await measure(page, before);
    const after = await page.evaluate(collect);
    const changes = await page.evaluate("window.layoutChanges");
    if (changes === 0 && JSON.stringify(before) === JSON.stringify(after)) return faults;
  }
  throw new Error(`page never settled: ${page.url()} changed during ${ATTEMPTS} measurements`);
}

async function measure(page: Page, probe: Probe): Promise<Fault[]> {
  const faults: Fault[] = [];
  const runs: (Run & { element: number })[] = [];
  for (const raw of probe.runs) {
    const line = toLineBox(raw.box, raw.lineHeight);
    const { visible, cut } = clipText(line, raw.clips);
    // the page itself hides nothing, but what leaves it to the left or top cannot be reached
    const outside = line.right > 0 && line.left < -TOLERANCE;
    if (cut || outside) {
      faults.push({ kind: "cut", detail: `${quote(raw.text)} ${show(line)}` });
    }
    // a sliver left by a clamp or a clip is nothing anyone reads
    const seen = visible && width(visible) > TOLERANCE && height(visible) > TOLERANCE;
    if (visible && seen && visible.right > 0 && visible.bottom > 0) {
      const element = raw.chain[0]!;
      runs.push({ text: raw.text, box: visible, chain: raw.chain, stuck: raw.stuck, element });
    }
  }
  for (const [a, b] of findOverlaps(runs)) {
    faults.push({
      kind: "overlap",
      detail: `${quote(a.text)} ${show(a.box)} with ${quote(b.text)} ${show(b.box)}`,
    });
  }
  const ink = await page.evaluate(
    inkUnder,
    runs.map(({ element, box }) => ({
      element,
      // 1 px in from each side: a dot that only brushes the line box is no fault
      box: { left: box.left + 1, top: box.top + 1, right: box.right - 1, bottom: box.bottom - 1 },
    })),
  );
  const covers = await page.evaluate(
    hitTest,
    runs.map(({ element, box }) => ({ element, points: samplePoints(box) })),
  );
  runs.forEach((run, i) => {
    const by = [
      covers[i] ? `by ${covers[i]}` : null,
      // a 2 by 2 pixel touch is the tolerance
      ink[i]! > TOLERANCE * TOLERANCE ? `by dots (${ink[i]} px of canvas ink)` : null,
    ].filter(Boolean);
    if (by.length) {
      faults.push({
        kind: "covered",
        detail: `${quote(run.text)} ${show(run.box)} ${by.join(" and ")}`,
      });
    }
  });
  if (probe.scrollWidth > probe.clientWidth) {
    const causes = probe.wide.map((w) => `${w.name} to ${Math.round(w.right)}`).join("; ");
    faults.push({
      kind: "overflow",
      detail: `page is ${probe.scrollWidth} px wide in ${probe.clientWidth}: ${causes}`,
    });
  }
  return faults;
}

/** Down the page a screen at a time, so that what renders only when seen is there. */
export async function scrollThrough(page: Page) {
  // a bound: the job list loads more for as long as it is scrolled
  for (let step = 1; step <= 12; step++) {
    const end = await page.evaluate((n) => {
      scrollTo({ top: n * innerHeight * 0.8, behavior: "instant" });
      return scrollY + innerHeight >= document.documentElement.scrollHeight;
    }, step);
    await page.waitForTimeout(60);
    if (end) break;
  }
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
}
