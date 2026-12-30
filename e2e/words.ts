import type { Page } from "@playwright/test";

/**
 * What is wrong with the words of the page as they are drawn: two pieces of text on top of each
 * other, one cut to nothing, or one outside the panel it belongs to.
 */
export const wordFaults = (page: Page) =>
  page.evaluate(() => {
    type Box = { left: number; top: number; right: number; bottom: number };
    const texts: { text: string; node: Element; boxes: Box[] }[] = [];
    const faults: string[] = [];
    const main = document.querySelector("main")!;
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement!;
      const text = node.textContent!.trim();
      if (!text || !element.checkVisibility({ visibilityProperty: true })) continue;
      // what is for a screen reader only, and what a closed disclosure holds
      if (element.closest(".sr-only, option, [role=listbox], details > :not(summary)")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      let boxes: Box[] = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      // as much of it as its ancestors let be seen
      let drawn = boxes;
      for (let e: Element | null = element; e && e !== main; e = e.parentElement) {
        const style = getComputedStyle(e);
        if (style.position === "absolute" && e.clientWidth <= 1) drawn = boxes = [];
        if (style.overflowX === "visible" && style.overflowY === "visible") continue;
        const clip = e.getBoundingClientRect();
        // a row that scrolls sideways holds what is past its edge for a swipe
        drawn = drawn.flatMap((b) => {
          const cut = {
            left: Math.max(b.left, clip.left),
            top: Math.max(b.top, clip.top),
            right: Math.min(b.right, clip.right),
            bottom: Math.min(b.bottom, clip.bottom),
          };
          return cut.right - cut.left > 1 && cut.bottom - cut.top > 1 ? [cut] : [];
        });
      }
      if (!boxes.length) continue;
      const scrolls = element.closest(".next-scroll, .ad-docked-body");
      if (!drawn.length) {
        if (!scrolls) faults.push(`cut to nothing: ${text}`);
        continue;
      }
      // cut with an ellipsis, it still has to say something
      if (element.clientWidth > 0 && element.clientWidth < 24 && element.scrollWidth > 24)
        faults.push(`cut to ${element.clientWidth}px: ${text}`);
      const panel = element.closest(".side, .next, .skills, .far-all");
      const room = panel && getComputedStyle(panel).display !== "contents" ? panel : null;
      const edge = room?.getBoundingClientRect();
      for (const b of drawn) {
        if (!scrolls && (b.left < -1 || b.right > document.documentElement.clientWidth + 1))
          faults.push(`off the page: ${text}`);
        // the line's name stands on the line, half of it past the panel's edge
        if (edge && !element.closest(".line-label") && !scrolls) {
          if (b.left < edge.left - 2 || b.right > edge.right + 2)
            faults.push(`outside its panel: ${text}`);
        }
      }
      texts.push({ text, node: element, boxes: drawn });
    }
    for (const [i, a] of texts.entries()) {
      for (const b of texts.slice(i + 1)) {
        // a line's own box is taller than its letters: a pixel or two of two lines may meet
        const hit = a.boxes.some((p) =>
          b.boxes.some(
            (q) =>
              Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 &&
              Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4,
          ),
        );
        if (hit) faults.push(`on each other: "${a.text}" and "${b.text}"`);
      }
    }
    return [...new Set(faults)];
  });

/** Sets the stack of the open page, in its store: found where the page's parts are given it. */
export const setStack = (page: Page, skills: readonly string[]) =>
  page.evaluate(async (skills) => {
    const main = document.querySelector("main")!;
    const key = Object.keys(main).find((k) => k.startsWith("__reactFiber"))!;
    type Fiber = {
      return: Fiber | null;
      memoizedProps: { store?: { dispatch: (action: unknown) => void } };
    };
    let fiber = (main as unknown as Record<string, Fiber>)[key]!;
    while (!fiber.memoizedProps?.store) fiber = fiber.return!;
    fiber.memoizedProps.store.dispatch({ type: "simulator/setAll", payload: skills });
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const field = document.querySelector<HTMLElement>("[data-field]")!;
    // the pairs are ranked in a task of their own
    for (let i = 0; i < 4; i++) await frame();
    while (field.dataset.flight !== "landed") await frame();
    await new Promise((done) => setTimeout(done, 40));
    for (let i = 0; i < 3; i++) await frame();
  }, skills);
