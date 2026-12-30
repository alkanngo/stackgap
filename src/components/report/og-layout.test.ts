import { describe, expect, it } from "vitest";
import { formatCount } from "@/lib/format";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { BOX, HEIGHT, LINE, WIDTH, ogLayout, textWidth } from "./og-layout";

type Box = { x: number; y: number; width: number; height: number };

const SIZES = [0, 1, 9, 45, 660, 3000];
const LABELS = [
  ["3\u00a0or\u00a0more away", "2\u00a0skills away", "1\u00a0skill away"],
  ["0–29%", "30–49%", "50–69%"],
];
const longest = TAXONOMY.map((s) => s.name)
  .sort((a, b) => textWidth(b, 40) - textWidth(a, 40))
  .slice(0, 5);

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("the words of a report's share picture", () => {
  it("never overlap or leave the picture", () => {
    const faults: string[] = [];
    for (const labels of LABELS) {
      for (const [far, mid, near] of SIZES.flatMap((a) =>
        SIZES.flatMap((b) => SIZES.map((c) => [a, b, c] as const)),
      )) {
        const ns = [far, mid, near];
        // where blocks may end: spread out, and all crowded against either side
        for (const ends of [
          [500, 700, 826],
          [786, 806, 826],
          [52, 56, 60],
        ]) {
          for (const over of SIZES) {
            const at = ogLayout({
              title: `${longest[0]} and ${longest[1]} would add ${formatCount(3000)}.`,
              skills: `${longest.slice(0, 4).join(", ")} and 8 more`,
              match: labels === LABELS[1] ? "Match" : "",
              groups: ns.map((n, i) => ({
                number: formatCount(n),
                label: labels[i]!,
                end: n ? ends[i]! : null,
              })),
              over: { number: formatCount(over), caption: "ads match" },
              footer: "3,000 ads short of the line. Frozen on 30 September 2026.",
            });
            expect(at.heads.map((h) => h !== null)).toEqual(ns.map((n) => n > 0));
            const left = [at.brand, at.title, at.skills, at.match, ...at.heads, at.footer];
            const right = [at.number, at.caption, at.line];
            const boxes: Box[] = [...left, ...right].filter((box) => box !== null);
            for (const [i, a] of boxes.entries()) {
              if (a.x < 0 || a.y < 0 || a.x + a.width > WIDTH || a.y + a.height > HEIGHT)
                faults.push(`outside: ${JSON.stringify(a)}`);
              for (const b of boxes.slice(i + 1))
                if (overlap(a, b)) faults.push(`${JSON.stringify(a)} on ${JSON.stringify(b)}`);
            }
            for (const box of left) if (box) expect(box.x + box.width).toBeLessThan(LINE - 2);
            for (const box of right) expect(box.x).toBeGreaterThan(LINE + 2);
            // the words over the mass stay over it
            for (const head of at.heads)
              if (head) expect(head.y + head.height).toBeLessThanOrEqual(BOX.top);
            for (const text of [at.title, at.skills]) expect(text.lines.length).toBeLessThan(3);
          }
        }
      }
    }
    expect(faults.slice(0, 5)).toEqual([]);
  });
});
