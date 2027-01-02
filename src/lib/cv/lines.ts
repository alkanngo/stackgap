/**
 * Positioned pieces of text to readable lines. Pure. A PDF has no lines, paragraphs or columns,
 * only glyphs at places, in whatever order the program that wrote it chose.
 */
import { INTER_GLYPHS } from "./glyphs";

export interface Item {
  str: string;
  /** Left edge and baseline, y growing downwards. */
  x: number;
  y: number;
  width: number;
  /** Font size, in the same unit. */
  size: number;
}

/** Marks the start of another column: what a heading opened does not reach across it. */
export const COLUMN_BREAK = "\f";

interface Segment {
  x0: number;
  x1: number;
  y: number;
  size: number;
  text: string;
  parts: Item[];
}

/** A gap this wide, in font sizes, is never a space between words. */
const WIDE_GAP = 1.6;
/** A gap this wide, in font sizes, is a space that the text does not spell. */
const SPACE_GAP = 0.17;
/** Where Symbol and Wingdings keep the bullets that editors write. */
const SYMBOL_BULLETS = /[\uf076\uf0a7\uf0b7\uf0d8\uf0fc]/;
const BULLET = /^[-–*•·▪◦‣●○■□➢►]$/u;

/** "J a v a" in one piece: a glyph, a space, a glyph, to the end. */
const SPACED_OUT = /^(?:[\p{L}\p{N}+#.] ){2,}[\p{L}\p{N}+#.]$/u;
const unspaced = (text: string) =>
  text
    .split(/ {2,}/)
    .map((word) => (SPACED_OUT.test(word) ? word.replaceAll(" ", "") : word))
    .join(" ");

/** The gaps of a run of single glyphs that are wider than its letter spacing divide words. */
function letterGap(parts: Item[], from: number): number | null {
  const gaps: number[] = [];
  for (let i = from; i + 1 < parts.length; i++) {
    const [a, b] = [parts[i]!, parts[i + 1]!];
    if (a.str.trim().length !== 1 || b.str.trim().length !== 1) break;
    gaps.push(b.x - a.x - a.width);
  }
  if (gaps.length < 2) return null;
  return gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
}

function textOf(parts: Item[]): string {
  let out = "";
  let end = 0;
  let spacing: number | null = null;
  parts.forEach((part, i) => {
    const str = unspaced(part.str.trim());
    if (out) {
      const previous = parts[i - 1]!;
      const gap = part.x - end;
      const glyphs = str.length === 1 && previous.str.trim().length === 1;
      if (!glyphs) spacing = null;
      else spacing ??= letterGap(parts, i - 1);
      const spaced =
        spacing === null
          ? gap > SPACE_GAP * part.size || /^\s/.test(part.str) || /\s$/.test(previous.str)
          : gap > Math.max(spacing, 0) * 1.6 + 0.1 * part.size;
      if (spaced) out += " ";
    }
    out += str;
    end = Math.max(end, part.x + part.width);
  });
  return out;
}

function segment(parts: Item[]): Segment {
  return {
    x0: parts[0]!.x,
    x1: Math.max(...parts.map((p) => p.x + p.width)),
    y: parts[0]!.y,
    size: Math.max(...parts.map((p) => p.size)),
    text: textOf(parts),
    parts,
  };
}

/** Items on one baseline, split where a wide gap parts them. */
function segmentsOf(items: Item[]): Segment[] {
  const rows: Item[][] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && item.y - row[0]!.y <= 0.35 * Math.min(item.size, row[0]!.size)) row.push(item);
    else rows.push([item]);
  }
  const segments: Segment[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let parts: Item[] = [];
    let end = 0;
    for (const item of row) {
      const bulletOnly = parts.length === 1 && BULLET.test(parts[0]!.str.trim());
      const gap = item.x - end;
      if (parts.length && !bulletOnly && gap > WIDE_GAP * Math.min(item.size, parts.at(-1)!.size)) {
        segments.push(segment(parts));
        parts = [];
      }
      end = parts.length ? Math.max(end, item.x + item.width) : item.x + item.width;
      parts.push(item);
    }
    if (parts.length) segments.push(segment(parts));
  }
  return segments;
}

/** Where many segments start, right of the left margin: a column may begin there. */
function columnStarts(segments: Segment[]): number[] {
  const left = Math.min(...segments.map((s) => s.x0));
  const counts = new Map<number, number>();
  for (const s of segments) {
    for (const part of s.parts) {
      const x = Math.round(part.x);
      if (x > left + 40) counts.set(x, (counts.get(x) ?? 0) + 1);
    }
  }
  return [...counts]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([x]) => x);
}

/** Cuts a segment that runs into a column start over a gap too narrow to be seen by itself. */
function cutAt(s: Segment, x: number): Segment[] {
  const i = s.parts.findIndex((p) => Math.abs(p.x - x) < 1.5);
  if (i <= 0) return [s];
  const before = s.parts[i - 1]!;
  if (x - (before.x + before.width) < 0.6 * before.size) return [s];
  return [segment(s.parts.slice(0, i)), segment(s.parts.slice(i))];
}

/** The share of lines with another line close below: high in running columns, low beside labels. */
function density(segments: Segment[]): number {
  const ys = segments.map((s) => s.y).sort((a, b) => a - b);
  const size = Math.max(...segments.map((s) => s.size));
  const close = ys.slice(1).filter((y, i) => y - ys[i]! <= 2.2 * size).length;
  return close / (ys.length - 1);
}

const heightOf = (segments: Segment[]) =>
  Math.max(...segments.map((s) => s.y)) - Math.min(...segments.map((s) => s.y));

const beside = (a: Segment, b: Segment) => Math.abs(a.y - b.y) <= 0.35 * Math.min(a.size, b.size);

/** "C#, TypeScript": short things with commas between, not a sentence that has one. */
const isList = (text: string) => {
  const items = text.split(",");
  return items.length > 1 && items.every((item) => item.trim().split(/\s+/).length <= 3);
};

/** Short labels one under the other, each with a list beside it: "Languages | C#, TypeScript". */
function isTable(left: Segment[], right: Segment[]): boolean {
  const labelled = left.filter(
    (l) => l.text.split(/\s+/).length <= 3 && right.some((r) => beside(l, r) && isList(r.text)),
  );
  if (labelled.length < 2) return false;
  // What stands above and below the table is not asked about.
  const ys = labelled.map((s) => s.y);
  const within = (s: Segment) => s.y >= Math.min(...ys) && s.y <= Math.max(...ys);
  return (
    labelled.length >= 0.9 * left.filter(within).length &&
    labelled.length >= 0.6 * right.filter(within).length
  );
}

/**
 * Columns of the page are read down; anything else across. They run along much of the page, both
 * sides are running lines, and it is no table. A short table or a few dates beside their rows
 * fail one of these, and a side column too short to pass is read across, which glues nothing.
 */
function isColumns(left: Segment[], right: Segment[], pageHeight: number): boolean {
  if (left.length < 3 || right.length < 3) return false;
  const height = heightOf([...left, ...right]);
  return (
    height >= 0.5 * pageHeight &&
    [left, right].every((side) => heightOf(side) >= 0.35 * height && density(side) >= 0.5) &&
    !isTable(left, right)
  );
}

const inRows = (segments: Segment[]) => [...segments].sort((a, b) => a.y - b.y || a.x0 - b.x0);

/**
 * The page in reading order, column after column. A line across both columns ends the columns
 * above it.
 */
function ordered(segments: Segment[], depth: number, pageHeight: number): Segment[][] {
  if (depth < 3 && segments.length >= 6) {
    for (const x of columnStarts(segments)) {
      const cut = segments.flatMap((s) => cutAt(s, x));
      const left = cut.filter((s) => s.x1 <= x + 0.5);
      const right = cut.filter((s) => s.x0 >= x - 1.5);
      const across = cut.filter((s) => !left.includes(s) && !right.includes(s));
      const out: Segment[][] = [];
      let rows: Segment[] = [];
      let split = false;
      const edges = [...across.sort((a, b) => a.y - b.y), null];
      let top = -Infinity;
      for (const edge of edges) {
        const bottom = edge?.y ?? Infinity;
        const [l, r] = [left, right].map((side) => side.filter((s) => s.y > top && s.y <= bottom));
        if (isColumns(l!, r!, pageHeight)) {
          split = true;
          if (rows.length) out.push(inRows(rows));
          rows = [];
          out.push(...ordered(l!, depth + 1, pageHeight), ...ordered(r!, depth + 1, pageHeight));
        } else rows.push(...l!, ...r!);
        if (edge) rows.push(edge);
        top = bottom;
      }
      if (!split) continue;
      if (rows.length) out.push(inRows(rows));
      return out;
    }
  }
  return [inRows(segments)];
}

/** The lines of one page; an empty line where the text has a gap. */
export function linesOfPage(items: readonly Item[]): string[] {
  const visible = items.filter((item) => item.str.trim() && item.size > 0);
  if (!visible.length) return [];
  const lines: string[] = [];
  const segments = segmentsOf(visible);
  for (const [i, column] of ordered(segments, 0, heightOf(segments)).entries()) {
    if (i > 0) lines.push(COLUMN_BREAK);
    let previous: Segment | undefined;
    for (const s of column) {
      if (previous && s.y - previous.y > 1.9 * Math.max(s.size, previous.size)) lines.push("");
      lines.push(s.text);
      previous = s;
    }
  }
  return lines;
}

/** First halves of words that keep their hyphen when a line ends on it. */
const HYPHENATED =
  /(?<![\p{L}])(?:full|front|back|scikit|objective|test|object|cross|self|high|real|open|end)-$/iu;

/**
 * Text as it is meant: ligatures and full-width forms as plain letters (NFKC for those alone, as
 * it would also rewrite "™" and "²"), no invisible characters, words broken over lines whole.
 */
export function cleanText(text: string): string {
  const plain = text
    .replace(/\r\n?/g, "\n")
    .replace(/[\ufb00-\ufb4f\uff01-\uff5e]+/g, (run) => run.normalize("NFKC"))
    .replace(/([CF])\u266f/g, "$1#")
    .replace(/\u00ad[ \t]*\n[ \t]*/g, "")
    // Also the marks and embeddings that set the direction of text.
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, "")
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ")
    .replace(/\u2010|\u2011/g, "-")
    // A private-use character means what its font says. One that is unknown here, such as the
    // icon before a phone number, must not glue the words around it.
    .replace(/[\ue000-\uf8ff]/g, (c) =>
      SYMBOL_BULLETS.test(c) ? "•" : (INTER_GLYPHS.get(c) ?? " "),
    )
    .replace(/[\u0000-\u0008\u000e-\u001f]/g, "");
  const lines = plain.split("\n");
  for (let i = 0; i + 1 < lines.length; i++) {
    const line = lines[i]!.trimEnd();
    const next = lines[i + 1]!.trimStart();
    // "front- och backend" is two words; "develop-" and "ment" are one.
    if (!/\p{Ll}-$/u.test(line) || !/^\p{Ll}/u.test(next)) continue;
    if (/^(?:and|or|och|eller|samt)(?![\p{L}])/u.test(next)) continue;
    const word = /^\S+/.exec(next)![0];
    lines[i] = (HYPHENATED.test(line) ? line : line.slice(0, -1)) + word;
    lines[i + 1] = next.slice(word.length).trimStart();
  }
  return lines.join("\n");
}
