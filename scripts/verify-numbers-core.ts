/**
 * The pure half of verify:numbers: how a rendered value is compared with its query result, and
 * which digits may appear in the page without naming where they come from.
 */

/** Elements whose text is not checked. Everything else with a digit must be accounted for. */
export const EXEMPT_SELECTOR = [
  "[data-metric]", // checked against its query
  "[data-number-source]", // says where it comes from (ad text, definition, frozen report, ...)
  "time", // dates and times
  "code", // API examples and SQL
  "pre",
  "blockquote", // quoted from an ad
  "q",
  "script",
  "style",
  "noscript",
].join(",");

const MONTH =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

/** The documented allow-list. Each rule removes what it matches before looking for digits. */
export const ALLOWED: readonly { why: string; pattern: RegExp }[] = [
  { why: "ISO date, month or time", pattern: /\b\d{4}-\d{2}(-\d{2}([T ][\d:.]+Z?)?)?\b/g },
  { why: "clock time", pattern: /\b\d{1,2}:\d{2}(:\d{2})?\b/g },
  {
    why: "written date",
    pattern: new RegExp(`\\b(\\d{1,2} )?${MONTH}( \\d{1,2},?)?( (19|20)\\d{2})?\\b`, "g"),
  },
  { why: "quarter", pattern: /\b(19|20)\d{2}[- ]Q[1-4]\b|\bQ[1-4] (19|20)\d{2}\b/g },
  {
    why: "year",
    pattern: /(?<![\d.,])20[1-3]\d(?![\d.,]*\d|\s*(%|ads?\b|jobs?\b|skills?\b|compan|boards?\b))/g,
  },
  { why: "version number", pattern: /\bv\d+(\.\d+)*\b|\b\d+\.\d+\.\d+\b/g },
  // A token that mixes letters and digits is a name (C++20, K6, ES2023, B2B), but "12k" is a count.
  {
    why: "technical name",
    pattern:
      /(?<![\w+#.])(?![\d.,]+[kKmM](?![\w+#]))(?=[\w+#.-]*[A-Za-z])(?=[\w+#.-]*\d)[\w+#.-]+/g,
  },
  { why: "standard number", pattern: /\b(ISO(\/IEC)?|RFC|WCAG) ?\d+(\.\d+)*\b/g },
  { why: "the line, fixed by definition", pattern: /(?<![\d.,])70\s?%/g },
  { why: "scoring rule, fixed by definition", pattern: /\b(fewer than|at least) 2 skills\b/g },
];

/** `names` are taken from the database (skills, companies): digits inside them are not counts. */
export function strayNumbers(text: string, names: readonly string[] = []): string[] {
  let rest = text;
  for (const name of names) if (/\d/.test(name)) rest = rest.split(name).join(" ");
  for (const { pattern } of ALLOWED) rest = rest.replace(pattern, " ");
  return rest.match(/\d+(?:[.,\u00a0\u202f ]\d{3})*(?:[.,]\d+)?/g) ?? [];
}

export type QueryValue = number | string | null | undefined;

/** Returns why the rendered element disagrees with the query, or null when it agrees. */
export function mismatch(rendered: string | null, expected: QueryValue, text: string) {
  if (expected === null || expected === undefined) return "the query returns no value";
  if (rendered === null) return "no data-value";
  const same =
    typeof expected === "number"
      ? rendered.trim() !== "" && Number(rendered) === expected
      : rendered === expected;
  if (!same) return `data-value ${rendered} but the query says ${expected}`;
  // A plain grouped integer on screen must be the same integer as the attribute.
  const shown = text.trim();
  if (/^\d{1,3}([,\u00a0\u202f ]?\d{3})*$/.test(shown) && Number.isInteger(Number(rendered))) {
    if (Number(shown.replace(/\D/g, "")) !== Number(rendered)) {
      return `shows "${shown}" but data-value is ${rendered}`;
    }
  }
  // A percentage on screen is the value itself, or the value as a fraction of one.
  const percent = /^(\d+(?:\.(\d+))?)\s?%$/.exec(shown);
  if (percent) {
    const [, number, decimals = ""] = percent;
    const step = 10 ** -decimals.length;
    const near = (value: number) => Math.abs(Number(number) - value) < step;
    if (!near(Number(rendered)) && !near(100 * Number(rendered))) {
      return `shows "${shown}" but data-value is ${rendered}`;
    }
  }
  return null;
}
