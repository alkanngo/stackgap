/**
 * Text to skills. Pure and deterministic. One tokenising pass finds candidate mentions through a
 * hash lookup; sentences, sections and context rules are evaluated only around candidates.
 */
import {
  SNIPPET_MAX_LENGTH,
  type ExtractedSkill,
  type ExtractorInput,
  type Requirement,
} from "../../contract";
import { isContactSentence, redactContacts, removeSignOffs } from "../../ingest/scrub";
import { ALIASES, COMBINED, COMPOUND_STEMS, COMPOUND_SUFFIXES } from "./aliases";
import { ownProducts } from "./employer";
import { isNoise } from "./noise";
import { RULES, type Mention } from "./rules";
import { headingOf, isBullet, leadInOf, requirementOf, type Section } from "./sections";

/** Bump whenever the same input can give a different result. */
export const EXTRACTOR_VERSION = 6;

export interface ExtractInput extends ExtractorInput {
  language?: string | null;
}

interface Form {
  /** Lower-cased tokens. */
  tokens: string[];
  /** Separator written before each token after the first. */
  gaps: string[];
  leadingDot: boolean;
  exact: string[] | null;
  key: string;
  slugs: readonly string[];
}

const TOKEN = /[\p{L}\p{N}_]+(?:[+#]+)?/gu;

const FORMS = new Map<string, Form[]>();
for (const [slug, list] of Object.entries(ALIASES)) {
  for (const entry of list.split("|")) {
    const exact = entry.startsWith("=");
    const alias = exact ? entry.slice(1) : entry;
    const matches = [...alias.matchAll(TOKEN)];
    const form: Form = {
      tokens: matches.map((m) => m[0].toLowerCase()),
      gaps: matches
        .slice(1)
        .map((m, i) => alias.slice(matches[i]!.index + matches[i]![0].length, m.index)),
      leadingDot: alias.startsWith("."),
      exact: exact ? matches.map((m) => m[0]) : null,
      key: alias.toLowerCase(),
      slugs: COMBINED[alias.toLowerCase()] ?? [slug],
    };
    const bucket = FORMS.get(form.tokens[0]!);
    if (bucket) bucket.push(form);
    else FORMS.set(form.tokens[0]!, [form]);
  }
}
for (const [alias, slugs] of Object.entries(COMBINED)) {
  const matches = [...alias.matchAll(TOKEN)];
  const bucket = FORMS.get(matches[0]![0]) ?? [];
  if (!bucket.some((f) => f.key === alias)) {
    bucket.push({
      tokens: matches.map((m) => m[0]),
      gaps: matches
        .slice(1)
        .map((m, i) => alias.slice(matches[i]!.index + matches[i]![0].length, m.index)),
      leadingDot: false,
      exact: null,
      key: alias,
      slugs,
    });
  }
  FORMS.set(matches[0]![0], bucket);
}
// Longest first, then case-sensitive forms before loose ones.
for (const bucket of FORMS.values()) {
  bucket.sort((a, b) => b.tokens.length - a.tokens.length || Number(!!b.exact) - Number(!!a.exact));
}

interface Token {
  text: string;
  lower: string;
  start: number;
}

const endOf = (token: Token) => token.start + token.text.length;

export interface Hit {
  start: number;
  end: number;
  slugs: readonly string[];
  rule: ((m: Mention) => boolean) | undefined;
  accepted: boolean;
}

function gapFits(expected: string, actual: string): boolean {
  if (expected === "." || expected === "&") return actual === expected;
  if (expected === "/") return /^ ?\/ ?$/.test(actual);
  // Space and hyphen are interchangeable; line breaks never join words.
  return /^[ \t\u00a0\u2010-\u2013-]{1,3}$/.test(actual);
}

function formAt(form: Form, tokens: Token[], i: number, text: string): boolean {
  const first = tokens[i]!;
  if (form.leadingDot) {
    if (text[first.start - 1] !== ".") return false;
    if (/[\p{L}\p{N}]/u.test(text[first.start - 2] ?? "")) return false;
  }
  for (let k = 0; k < form.tokens.length; k++) {
    const token = tokens[i + k];
    if (!token) return false;
    if (k > 0 && token.lower !== form.tokens[k]) return false;
    if (form.exact && token.text !== form.exact[k]) return false;
    if (k > 0 && !gapFits(form.gaps[k - 1]!, text.slice(endOf(tokens[i + k - 1]!), token.start))) {
      return false;
    }
  }
  return true;
}

// Cheap rejection: most tokens cannot end in any suffix.
const SUFFIX_TAILS = new Set(COMPOUND_SUFFIXES.map((s) => s.slice(-2)));

function compoundStem(lower: string): string | null {
  if (lower.length < 6 || !SUFFIX_TAILS.has(lower.slice(-2))) return null;
  for (const suffix of COMPOUND_SUFFIXES) {
    if (lower.length > suffix.length && lower.endsWith(suffix)) {
      const stem = lower.slice(0, -suffix.length);
      if (COMPOUND_STEMS.has(stem)) return stem;
    }
  }
  return null;
}

export function findHits(text: string): Hit[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(TOKEN)) {
    tokens.push({
      text: m[0],
      lower: m[0].toLowerCase(),
      start: m.index,
    });
  }
  const hits: Hit[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const form = FORMS.get(token.lower)?.find((f) => formAt(f, tokens, i, text));
    if (form) {
      const last = tokens[i + form.tokens.length - 1]!;
      const rule = form.slugs.length === 1 ? RULES[form.slugs[0]!]?.[form.key] : undefined;
      hits.push({
        start: form.leadingDot ? token.start - 1 : token.start,
        end: endOf(last),
        slugs: form.slugs,
        rule,
        accepted: !rule,
      });
      i += form.tokens.length - 1;
      continue;
    }
    const stem = compoundStem(token.lower);
    if (stem === null) continue;
    const slugs =
      stem === "net"
        ? text[token.start - 1] === "."
          ? ["dotnet"]
          : null
        : FORMS.get(stem)?.find((f) => f.tokens.length === 1)?.slugs;
    if (slugs)
      hits.push({ start: token.start, end: endOf(token), slugs, rule: undefined, accepted: true });
  }
  return hits;
}

/** Only separators and conjunctions between two mentions: they belong to one list. */
const LIST_GAP =
  /^[\s,/|&+·•*()-]{0,8}(?:(?:and\/or|och\/eller|and|or|och|eller|samt)\b)?[\s,/|&+·•*(-]{0,6}$/iu;

/** How judge() reads what stands between and after mentions. A CV writes levels there. */
export interface Reading {
  listed: (gap: string) => boolean;
  after: (after: string) => string;
  /** How many neighbours a list is followed through, and how often the hits are gone over. */
  reach: number;
  rounds: number;
}

const AD_READING: Reading = {
  listed: (gap) => LIST_GAP.test(gap),
  after: (after) => after,
  reach: Infinity,
  rounds: Infinity,
};

export function judge(text: string, hits: Hit[], reading = AD_READING): void {
  const inAd = new Set(hits.filter((h) => h.accepted).flatMap((h) => h.slugs));
  // Accepting one mention can vouch for its neighbour, so repeat until nothing changes.
  for (let changed = true, round = 0; changed && round < reading.rounds; round++) {
    changed = false;
    hits.forEach((hit, i) => {
      if (hit.accepted || !hit.rule) return;
      // The line is looked for no further than the rules see, so that a long one costs no more.
      const lead = text.slice(Math.max(0, hit.start - 60), hit.start);
      const tail = text.slice(hit.end, hit.end + 60);
      const newline = tail.indexOf("\n");
      const inList = (wanted?: ReadonlySet<string>) =>
        [-1, 1].some((step) => {
          let previous = hit;
          for (let j = i + step; j >= 0 && j < hits.length; j += step) {
            if (Math.abs(j - i) > reading.reach) return false;
            const other = hits[j]!;
            const [a, b] = step < 0 ? [other, previous] : [previous, other];
            if (!reading.listed(text.slice(a.end, b.start))) return false;
            if (
              other.accepted &&
              other.slugs.some((s) => (!wanted || wanted.has(s)) && !hit.slugs.includes(s))
            ) {
              return true;
            }
            previous = other;
          }
          return false;
        });
      const mention: Mention = {
        raw: text.slice(hit.start, hit.end),
        before: lead.slice(lead.lastIndexOf("\n") + 1),
        after: reading.after(newline < 0 ? tail : tail.slice(0, newline)),
        inList,
        inAd: (wanted) => [...wanted].some((s) => inAd.has(s)),
      };
      if (hit.rule(mention)) {
        hit.accepted = true;
        changed = true;
        for (const s of hit.slugs) inAd.add(s);
      }
    });
  }
}

/** Ends of sentences inside a line; common abbreviations do not end one. */
const SENTENCE_END =
  /(?<![\s(](?:e\.g|i\.e|t\.ex|bl\.a|m\.fl|s\.k|etc|resp|inkl|ca|vs))[.!?]+["')\]]*\s+(?=[\p{Lu}\p{N}"'(•*-])/gu;

interface Sentence {
  start: number;
  end: number;
  section: Section;
  contact: boolean | null;
}

export function sentencesOf(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  // The heading's section, and what the latest lead-in sentence says about the lines after it.
  let heading: Section = "other";
  let lead: "preferred" | "required" | "self" | null = null;
  let listed = false;
  let offset = 0;
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    const opened = headingOf(line);
    const intro = leadInOf(line, isBullet(lines[index + 1] ?? ""));
    if (intro === "preferred" || intro === "roster") {
      [lead, listed] = [intro === "roster" ? "self" : "preferred", false];
    } else if (opened && opened !== "other") {
      [heading, lead] = [opened, null];
    } else if (intro === "required") {
      [lead, listed] = [heading === "preferred" ? null : "required", false];
    } else if (opened) {
      [heading, lead] = [opened, null];
    } else if (intro === "plain") {
      lead = null;
    } else if (lead && isBullet(line)) {
      listed = true;
    } else if (lead && listed && line.trim()) {
      // The list the lead-in announced has ended.
      lead = null;
    }
    const section: Section = lead ?? heading;
    let from = 0;
    if (line.length > 40) {
      for (const m of line.matchAll(SENTENCE_END)) {
        sentences.push({
          start: offset + from,
          end: offset + m.index + m[0].length,
          section,
          contact: null,
        });
        from = m.index + m[0].length;
      }
    }
    sentences.push({ start: offset + from, end: offset + line.length, section, contact: null });
    offset += line.length + 1;
  }
  return sentences;
}

/** At most `SNIPPET_MAX_LENGTH` characters around the mention, cut between words. */
export function snippetOf(sentence: string, at: number, length: number): string {
  let from = 0;
  let to = sentence.length;
  if (to > SNIPPET_MAX_LENGTH) {
    const room = SNIPPET_MAX_LENGTH - 2;
    from = Math.max(0, Math.min(at - Math.floor((room - length) / 2), sentence.length - room));
    to = Math.min(sentence.length, from + room);
    if (from > 0) {
      const space = sentence.indexOf(" ", from - 1);
      if (space >= 0 && space < at) from = space + 1;
    }
    if (to < sentence.length) {
      const space = sentence.lastIndexOf(" ", to);
      if (space >= at + length) to = space;
    }
  }
  const body = sentence
    .slice(from, to)
    .replace(/^\s*(?:##|[-*•·▪◦‣–])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  const cut = `${from > 0 ? "…" : ""}${body}${to < sentence.length ? "…" : ""}`;
  return redactContacts(cut).slice(0, SNIPPET_MAX_LENGTH);
}

const OTHER_COMPANIES =
  /(?<![\p{L}])(?:customers?,? (?:including|such as|like)|(?:companies|brands|organi[sz]ations|teams) (?:like|such as)|(?:teams|roles) at [^.]{0,60}(?:e\.g\.|such as|like)|(?:teams|roles) at [^.]{0,60}(?:e\\.g\\.|such as|like)|trusted by|backed by|(?:leading )?investors|bland (?:våra )?kunder|kunder som)(?![\p{L}])/iu;

function inUrl(text: string, start: number, end: number): boolean {
  let from = start;
  while (from > 0 && !/\s/.test(text[from - 1]!)) from--;
  return /^\(?(?:https?:\/\/|www\.)/i.test(text.slice(from, end));
}

const RANK: Record<Requirement, number> = { required: 2, preferred: 1, unknown: 0 };

export function extract(input: ExtractInput): ExtractedSkill[] {
  const found = new Map<string, ExtractedSkill>();
  const own = ownProducts(input.company ?? undefined);
  const title = input.title.replace(/\s+/g, " ").trim();
  // Some boards collapse a list into one paragraph: "…automation.- Experience with…".
  const body = removeSignOffs(input.text.replace(/\r\n?/g, "\n")).replace(
    /([.:!?])[ \t]?- (?=\p{Lu})/gu,
    "$1\n- ",
  );
  // The same collapse can leave the next lead-in at the end of the last item.
  const unfolded = body.replace(/^(- .*[.!?]) (\p{Lu}[^.!?\n]*:)$/gmu, "$1\n$2");
  // The title is the first line, so that list and in-ad rules see title and body together.
  const text = `${title}\n${unfolded}`;
  const hits = findHits(text);
  if (hits.length === 0) return [];
  judge(text, hits);

  const sentences = sentencesOf(text);
  let s = 0;
  for (const hit of hits) {
    if (!hit.accepted) continue;
    while (s < sentences.length - 1 && hit.start >= sentences[s]!.end) s++;
    const sentence = sentences[s]!;
    const inTitle = hit.start < title.length;
    const raw = text.slice(sentence.start, sentence.end);
    sentence.contact ??= isContactSentence(raw);
    if (sentence.contact) continue;
    const section: Section = inTitle ? "other" : sentence.section;
    const requirement = requirementOf(raw, hit.start - sentence.start, section);
    if (
      requirement === "unknown" &&
      !inTitle &&
      isNoise(raw, section === "self", input.company ?? null)
    ) {
      continue;
    }
    // A file extension or path segment in a link is not a skill.
    if (inUrl(text, hit.start, hit.end)) continue;
    // Customer and investor lists name companies, not the stack.
    if (OTHER_COMPANIES.test(raw)) continue;
    const employer =
      /^(?:['’]s\b|\s+(?:Labs|Inc|AB)\b)/.test(text.slice(hit.end, hit.end + 6)) ||
      /\b(?:At|Join)\s+$/.test(text.slice(Math.max(0, hit.start - 6), hit.start));
    for (const slug of hit.slugs) {
      // In the title the product is what the job is on; elsewhere outside the requirements it
      // is the employer talking about itself.
      const talk = !inTitle && (section === "other" || section === "self");
      if (own.has(slug) && (talk || employer)) continue;
      const current = found.get(slug);
      if (current && RANK[current.requirement] >= RANK[requirement]) {
        // A body sentence is better evidence than the bare title.
        if (current.requirement !== requirement || current.snippet !== redactContacts(title))
          continue;
      }
      const snippet = snippetOf(raw, hit.start - sentence.start, hit.end - hit.start);
      if (snippet) found.set(slug, { slug, requirement, snippet });
    }
  }
  return [...found.values()];
}
