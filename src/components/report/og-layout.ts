/**
 * Where the words of a report's share picture stand. All of it is arithmetic on the font's advance
 * widths, and the picture draws each line in its own box, so no two can collide.
 */

export const WIDTH = 1200;
export const HEIGHT = 630;
/** 70 % of the width. */
export const LINE = 840;
/** The box of the mass, against the line. */
export const BOX = { left: 48, width: LINE - 48 - 14, height: 264, top: 312 };
/** Between two heads, and about the words. */
const GAP = 16;
const LEADING = 1.15;

/** Advance widths of Geist, the font the picture is drawn in, per 1000, from space to "~". */
// prettier-ignore
const ADVANCE = [250,213,346,478,629,802,620,178,274,274,430,558,201,419,201,480,663,384,619,613,615,626,593,524,604,593,297,297,544,540,544,559,906,668,680,703,694,603,590,700,713,270,597,640,580,877,743,739,650,733,672,640,552,689,667,945,606,576,544,347,455,347,426,557,248,551,595,546,595,561,395,594,581,244,260,590,267,877,581,573,595,595,379,520,392,575,536,819,585,537,537,389,264,389,523];

/** An upper bound on the width of a line. A character not in the table takes a full em. */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const char of text) {
    const code = char === "\u00a0" ? 32 : char.charCodeAt(0);
    em += ADVANCE[code - 32] ?? 1000;
  }
  return Math.ceil((em * size * 1.03) / 1000);
}

/** Words to lines no wider than `width`. */
function wrap(text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && textWidth(`${last} ${word}`, size) <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else if (word) lines.push(word);
  }
  return lines;
}

export type TextBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
  lines: string[];
};

/** A block of lines: the largest of the sizes at which it sits well on two lines at most. */
function paragraph(text: string, sizes: number[], x: number, y: number, width: number): TextBox {
  const fits = (size: number) => {
    const lines = wrap(text, size, width);
    // and no word left alone under the rest
    const alone = lines.length === 2 && !lines[1]!.includes(" ");
    return lines.length <= 2 && !alone && lines.every((line) => textWidth(line, size) <= width);
  };
  const size = sizes.find(fits) ?? sizes.at(-1)!;
  const lines = wrap(text, size, width);
  return { x, y, width, height: Math.ceil(lines.length * size * LEADING), size, lines };
}

const one = (text: string, size: number, x: number, y: number): TextBox => ({
  x,
  y,
  width: textWidth(text, size),
  height: Math.ceil(size * LEADING),
  size,
  lines: [text],
});

export type Head = { x: number; y: number; width: number; height: number; lines: string[] };

export const HEAD = { top: 240, number: 24, label: 16 };

/**
 * A head per group that holds ads, ending where its dots end. One that would run into the next
 * moves towards the far side. `ends` are where the blocks end, from the picture's left edge.
 */
function heads(
  groups: readonly { number: string; label: string; end: number | null }[],
  from: number,
): (Head | null)[] {
  const placed: (Head | null)[] = groups.map(({ number, label, end }) => {
    if (end === null) return null;
    // "1 skill away" on two lines: the space before "away" is the only one that breaks
    const lines = [number, ...label.split(" ")];
    const width = Math.max(
      ...lines.map((line, i) => textWidth(line, i ? HEAD.label : HEAD.number)),
    );
    const height = Math.ceil((HEAD.number + (lines.length - 1) * HEAD.label) * LEADING);
    return { x: end - width, y: HEAD.top, width, height, lines };
  });
  const there = placed.filter((head) => head !== null);
  let limit = LINE - 14;
  for (const head of [...there].reverse()) {
    head.x = Math.min(head.x, limit - head.width);
    limit = head.x - GAP;
  }
  let start = from;
  for (const head of there) {
    head.x = Math.max(head.x, start);
    start = head.x + head.width + GAP;
  }
  return placed;
}

export function ogLayout({
  brand: name = "Stackgap",
  title,
  skills,
  match,
  groups,
  over,
  footer,
}: {
  brand?: string;
  title: string;
  skills: string;
  /** The word over shares of a match, or nothing. */
  match: string;
  groups: readonly { number: string; label: string; end: number | null }[];
  over: { number: string; caption: string };
  footer: string;
}) {
  const left = BOX.left;
  const room = LINE - left - 32;
  const brand = one(name, 26, left, 28);
  const heading = paragraph(title, [40, 34, 28], left, brand.y + brand.height + 10, room);
  const below = heading.y + heading.height + 8;
  const list = paragraph(skills, [22, 19, 16], left, below, room);
  const word = match ? one(match, 18, left, HEAD.top) : null;

  const beside = LINE + 28;
  const space = WIDTH - beside - 32;
  const size = Math.min(150, Math.floor((space * 150) / textWidth(over.number, 150)));
  const number: TextBox = { ...one(over.number, size, beside, 48), height: size };
  const caption = one(over.caption, 30, beside, number.y + number.height);
  const line = one("70% line", 20, beside, caption.y + caption.height);
  return {
    brand,
    title: heading,
    skills: list,
    match: word,
    heads: heads(groups, word ? left + word.width + GAP : left),
    number,
    caption,
    line,
    footer: one(footer, 20, left, HEIGHT - 14 - Math.ceil(20 * LEADING)),
  };
}
