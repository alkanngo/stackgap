/**
 * What Inter's private-use code points stand for. Chromium writes them into a PDF's Unicode map for
 * glyph variants ("plus.case" beside capitals: "C++" reads as "C" and two of U+E09D) and keeps the
 * true text in /ActualText, which pdf.js does not give. Read from the font's own cmap and glyph
 * names: the base of "parenleft.case" is "(". Inter 4.0, 4.1 and 3.19 (rsms.me/inter, OFL-1.1),
 * which give no code point two meanings; only signs a CV can hold. Each row is a run of code points.
 */
const RUNS: readonly (readonly [first: number, characters: string])[] = [
  [0xe000, "x"],
  [0xe002, "G"],
  [0xe00c, "I"],
  [0xe02c, "a"],
  [0xe050, "l"],
  [0xe05f, "r"],
  [0xe06b, "0134690123456789013469()[]{}@-–"],
  [0xe08b, "—•"],
  [0xe092, ":,.:;<>≤≥=≠+−×÷±"],
  [0xe0a3, "~*in[]bcdfgqwyz[]01234567890123456789+−=()0123456789+−=()0123456789"],
  [0xe0f4, "i"],
  [0xe12b, "013469!?#-<>="],
  [0xe13a, "←→"],
  [0xe13e, "0123456789013469!?#-<>=+−×÷"],
  [0xe15b, "←→"],
  [0xe163, "q"],
  [0xe1d2, "←"],
  [0xe1d7, "→"],
  [0xe1e0, "a"],
  [0xe23f, "i"],
  [0xe244, "j"],
  [0xe2aa, ".,:;…!?·"],
  [0xe2b4, ":.,:;:"],
  [0xee06, "t"],
  [0xee0a, "I"],
  [0xee0d, "fff"],
  [0xee16, "ikln"],
  [0xee1b, "r"],
  [0xee26, "u"],
  [0xee46, "y:(){}[](){}[]--<>≤≥=≠+−×÷±"],
  [0xee62, "~*<>≤≥=≠+−×÷±"],
  [0xee70, "~*"],
  [0xee74, "G"],
  [0xee85, "mt"],
  [0xee88, ",;"],
  [0xee8b, "“"],
  [0xee8d, "‘"],
  [0xee9d, "`"],
];

export const INTER_GLYPHS: ReadonlyMap<string, string> = new Map(
  RUNS.flatMap(([first, characters]) =>
    [...characters].map((c, i) => [String.fromCharCode(first + i), c] as const),
  ),
);
