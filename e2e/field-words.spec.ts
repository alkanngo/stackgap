import type { Page } from "@playwright/test";
import { fieldModel, closestAds } from "../src/field/summary";
import type { FieldPayload } from "../src/contract";
import { expect, test } from "./fixtures";
import {
  landed,
  open,
  pileBox,
  steps as rows,
  adding,
  dots,
  startWithMine,
  embedded,
} from "./field-helpers";
import { setStack, wordFaults } from "./words";

/** The skills whose closest ads say the most: the longest rows the panel has to hold. */
const longest = (payload: FieldPayload, most: number) =>
  payload.skills
    .map(({ slug }) => {
      const length = closestAds(payload, fieldModel(payload, [slug]), 3).reduce(
        (sum, { ad, missing }) =>
          sum +
          payload.titles[ad]!.length +
          payload.companies[ad]!.length +
          missing.reduce((names, skill) => names + payload.skills[skill]!.name.length, 0),
        0,
      );
      return { slug, length };
    })
    .sort((a, b) => b.length - a.length)
    .slice(0, most)
    .map(({ slug }) => slug);

for (const width of [390, 1024, 1280, 1440, 1920]) {
  test(`no words on each other with the longest lists, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const payload = (await (await page.request.get("/api/field")).json()) as FieldPayload;
    const found: string[] = [];
    for (const slug of ["cobol", "adobe-creative-cloud", ...longest(payload, 12)]) {
      await setStack(page, [slug]);
      found.push(...(await wordFaults(page)).map((fault) => `${slug}: ${fault}`));
    }
    expect(found).toEqual([]);
  });
}

for (const width of [768, 1024, 1280, 1440, 1920]) {
  test(`every text of the field keeps off the others and off the dots, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    // as it opens, and after an add
    for (const add of [false, true]) {
      if (add) await rows(page).first().click();
      await landed(page);
      const pile = await pileBox(page);
      const found = await page.evaluate((pile) => {
        const texts: { words: string; box: DOMRect }[] = [];
        const walk = document.createTreeWalker(
          document.querySelector(".stage")!,
          NodeFilter.SHOW_TEXT,
        );
        while (walk.nextNode()) {
          const owner = walk.currentNode.parentElement!;
          const words = walk.currentNode.textContent!.trim();
          if (!words || owner.closest(".sr-only, [role=listbox]")) continue;
          // words kept for screen readers alone are clipped away by the style sheet
          let at: Element | null = owner;
          while (at && getComputedStyle(at).clipPath === "none") at = at.parentElement;
          if (at) continue;
          if (!owner.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          // a line cut off by its box (a third line of a title kept to two) is not seen
          const clip =
            getComputedStyle(owner).overflowY === "visible" ? null : owner.getBoundingClientRect();
          for (const box of range.getClientRects()) {
            if (clip && box.top > clip.bottom - 3) continue;
            if (box.width > 2 && box.height > 2) texts.push({ words, box });
          }
        }
        // the marks of the keys are part of what they say
        for (const mark of document.querySelectorAll(".stage :is(.key-dot, .ring-mark)")) {
          const box = mark.getBoundingClientRect();
          if (box.width > 0) texts.push({ words: "key mark", box });
        }
        const dots = [...document.querySelectorAll('.stage [data-dots="mass"]')]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.height > 0);
        if (pile.height > 0) dots.push(new DOMRect(pile.x, pile.y, pile.width, pile.height));
        const meet = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
        const faults: string[] = [];
        texts.forEach((a, i) => {
          for (const b of texts.slice(i + 1))
            if (meet(a.box, b.box)) faults.push(`"${a.words}" on "${b.words}"`);
          if (dots.some((d) => meet(a.box, d))) faults.push(`"${a.words}" on the dots`);
        });
        return faults;
      }, pile);
      expect(found).toEqual([]);
    }
  });
}

/** Reads the heads at every frame until told to stop: who lies on whom, and any count not shown. */
const watchHeads = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { faults: Set<string>; flew: number; stop: boolean };
    [w.faults, w.flew, w.stop] = [new Set(), 0, false];
    const look = () => {
      if (w.stop) return;
      if (document.querySelector('[data-flight="flying"]')) w.flew++;
      const heads = [...document.querySelectorAll(".stage .group-label .group-head")]
        // an empty group of a phone without skills is folded to nothing
        .filter((e) => e.checkVisibility() && e.closest("li")!.getBoundingClientRect().height > 0)
        .map((e) => ({ words: e.textContent!, box: e.getBoundingClientRect(), head: e }));
      for (const [i, a] of heads.entries()) {
        const count = a.head.querySelector(".group-count")!;
        const shown = count.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        if (!shown || !count.getBoundingClientRect().width || !/\d/.test(count.textContent!))
          w.faults.add(`no count in "${a.words}"`);
        for (const b of heads.slice(i + 1))
          if (
            Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 &&
            Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5
          )
            w.faults.add(`"${a.words}" on "${b.words}"`);
      }
      requestAnimationFrame(look);
    };
    look();
  });

/** Does `act`, and holds the heads at every frame of the flight it starts. */
async function fly(page: Page, act: () => Promise<unknown>) {
  await watchHeads(page);
  await act();
  // the flight is under way before its end is waited for
  await page.waitForFunction(() => (window as unknown as { flew: number }).flew > 3);
  await expect(dots(page)).toHaveAttribute("data-flight", "landed");
  const seen = await page.evaluate(() => {
    const w = window as unknown as { faults: Set<string>; flew: number; stop: boolean };
    w.stop = true;
    return [...w.faults];
  });
  expect(seen).toEqual([]);
}

for (const width of [390, 1024, 1440]) {
  for (const from of ["the example", "no skills"]) {
    for (const skill of [/^COBOL/, /^React(?! Native)/, /^C\+\+/]) {
      test(`heads in flight keep apart, from ${from} to ${skill.source} at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        // React is one of the example's skills: a stack without it, to add it to
        await embedded(page);
        await open(page);
        if (from === "no skills") await startWithMine(page);
        const box = await adding(page);
        await box.fill(skill.source.replace(/[\^\\]|\(.*\)/g, ""));
        await fly(page, () => page.getByRole("option", { name: skill }).first().click());
        const undo = page.getByRole("button", { name: "Undo", exact: true });
        await fly(page, () => undo.click());
      });
    }
  }
}

test("a moment after a step, the matches are all one size, on their grid", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // the pointer stays on the card it clicked
  await page.locator('.field-row[data-slot="0"] .field-pill').click();
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-field]")).toHaveAttribute("data-flight", "landed");
  const piled = await page.locator("[data-field] canvas").evaluate((canvas) => {
    const { dots } = (
      canvas as HTMLCanvasElement & {
        drawn: () => { dots: { x: number; y: number; r: number; group: number }[] };
      }
    ).drawn();
    const over = dots.filter((dot) => dot.group === -1);
    const places = (of: number[]) => [...new Set(of.map((v) => Math.round(v * 10) / 10))];
    const gaps = (of: number[]) =>
      places(of)
        .sort((a, b) => a - b)
        .flatMap((v, i, all) => (i ? [v - all[i - 1]!] : []));
    const steps = [...gaps(over.map((dot) => dot.x)), ...gaps(over.map((dot) => dot.y))];
    return {
      sizes: new Set(over.map((dot) => dot.r)).size,
      // one pitch, to the tenth of a pixel the places are read to: a pitch need not be whole
      uneven: Math.max(...steps) - Math.min(...steps),
      steps: steps.length,
    };
  });
  expect(piled.sizes).toBe(1);
  expect(piled.steps).toBeGreaterThan(0);
  expect(piled.uneven).toBeLessThanOrEqual(0.2);
});
