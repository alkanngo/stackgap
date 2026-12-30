/**
 * Shared by the browser tests and verify:layout: the stacks a visitor is likeliest to make, and
 * what must hold of the buttons under the field with each of them.
 */
import type { Page } from "@playwright/test";

export const SWEEP_WIDTHS = [390, 768, 1024, 1440] as const;
const SINGLES = 60;
const PAIRS = 20;

/** No button under this wide, none over this high. */
const MIN_WIDTH = 120;
const MAX_HEIGHT = 90;

/**
 * No skill, each of the most asked for alone, and pairs of them: the first with the second, the
 * third with the fourth, and so on.
 */
export async function sweptStacks(base: string): Promise<string[][]> {
  const response = await fetch(`${base}/api/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ skills { slug ads } }" }),
  });
  const { data } = (await response.json()) as { data: { skills: { slug: string; ads: number }[] } };
  const slugs = data.skills
    .sort((a, b) => b.ads - a.ads || a.slug.localeCompare(b.slug))
    .slice(0, SINGLES)
    .map((skill) => skill.slug);
  return [
    [],
    ...slugs.map((slug) => [slug]),
    ...Array.from({ length: PAIRS }, (_, i) => slugs.slice(2 * i, 2 * i + 2)),
  ];
}

/**
 * Names under the field on more lines than they may take, or out of their box, and bars that run
 * into words. In the four equal columns beside the line a long name takes a second line.
 */
export async function crowdedButtons(page: Page): Promise<string[]> {
  return page.locator(".field-pill").evaluateAll((pills) =>
    pills.flatMap((pill) => {
      const name = pill.querySelector(".next-name, .next-taken")!;
      const bar = pill.querySelector(".next-bar")?.getBoundingClientRect();
      const words = [...pill.querySelectorAll(":scope > span:not(.next-bar)")].map((span) =>
        span.getBoundingClientRect(),
      );
      const edge = pill.getBoundingClientRect().right;
      return [
        // the drawn plus may be a box of its own: it is the tops that tell the lines
        ...(new Set([...name.getClientRects()].map((box) => Math.round(box.top / 4))).size >
        (innerWidth >= 1024 ? 2 : 1)
          ? [`name on too many lines: ${pill.textContent}`]
          : []),
        ...([...name.getClientRects()].some((box) => box.right > edge)
          ? [`name out of its box: ${pill.textContent}`]
          : []),
        ...(bar && words.some((box) => box.bottom > bar.top + 0.5)
          ? [`bar on words: ${pill.textContent}`]
          : []),
      ];
    }),
  );
}

/** The buttons under the field that are too narrow or too high, with what they say. */
export async function misshapenButtons(page: Page): Promise<string[]> {
  return page.locator(".field-pill").evaluateAll(
    (pills, [width, height]) =>
      pills.flatMap((pill) => {
        const box = pill.getBoundingClientRect();
        return box.width >= width! && box.height <= height!
          ? []
          : [`${Math.round(box.width)}x${Math.round(box.height)} ${pill.textContent}`];
      }),
    [MIN_WIDTH, MAX_HEIGHT],
  );
}
