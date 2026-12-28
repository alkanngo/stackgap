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
import { collect, hitTest, inkUnder } from "./verify-layout-probe";

export const KINDS = ["overlap", "covered", "cut", "overflow"] as const;

export interface Fault {
  kind: (typeof KINDS)[number];
  detail: string;
}

const show = (b: Box) =>
  `[${[b.left, b.top, b.right, b.bottom].map((n) => Math.round(n)).join(",")}]`;
const quote = (text: string) => JSON.stringify(text.length > 60 ? `${text.slice(0, 57)}...` : text);

export async function findFaults(page: Page): Promise<Fault[]> {
  // tsx names inner functions through a helper that the page does not have
  await page.evaluate("globalThis.__name = (f) => f");
  await page.evaluate(() => scrollTo({ left: 0, top: 0, behavior: "instant" }));
  const probe = await page.evaluate(collect);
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
