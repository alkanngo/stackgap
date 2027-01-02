/**
 * The extractor's CV mode: the same tokeniser, aliases, rules and judge as for an ad, read as a
 * person's text about themselves. Which ad rule is kept, off or adapted stands in README.md.
 */
import { SNIPPET_MAX_LENGTH } from "../../contract";
import { findContacts } from "../../ingest/scrub";
import { COLUMN_BREAK, cleanText } from "../cv/lines";
import type { FoundSkill } from "../cv/types";
import { ALIASES } from "./aliases";
import { findHits, judge, type Hit } from "./index";
import { asLanguage, DATABASES, JS, LANGUAGES, type Mention } from "./rules";

/** More than thirty full pages; beyond it a paste is no CV, and reading it would stall the page. */
const MAX_CHARS = 200_000;
/** How far around a mention its line is looked at: a pasted text can be one long line. */
const REACH = 200;

/** Mentions of one skill that are read. No CV comes near it; a pasted wall of one word would. */
const MAX_MENTIONS = 200;

/** `skills`: a list of what one knows; under `interests` and `references` nothing counts. */
type Section = "skills" | "work" | "interests" | "licence" | "references" | "top" | "other";

const HEADINGS: readonly (readonly [Section, RegExp])[] = [
  [
    "skills",
    /^(?:(?:technical|tech|it|computer|core|key|main|digital|professional|other|tekniska?)[ -])?(?:skills?|skill ?set|competenc(?:es?|ies)|tech(?:nical)? ?stack|stack|technologies|tools|programming(?: languages?)?|languages?|frameworks?|databases?|platforms?|expertise|proficiencies|kompetens(?:er)?|kunskaper|färdigheter|kompetensområden|spetskompetens(?:er)?|programmeringsspråk|programspråk|programmering|språk|verktyg|tekniker|teknik|ramverk|databaser|datorvana|datorkunskaper|it-kunskaper|it-kompetens|(?:technical|tech) (?:environment|profile)|(?:teknisk|it)[ -](?:miljö|profil)|tools i use)(?: (?:and|&|och) [\p{L} -]+)?$/iu,
  ],
  [
    "interests",
    /^(?:(?:other|personal|my|övriga|mina|personliga) )?(?:interests|hobbies|hobby|hobbyer|intressen|fritid|fritidsintressen|fritidsaktiviteter|leisure|spare time)(?: (?:and|&|och) \p{L}+(?: \p{L}+)?)?$/iu,
  ],
  ["licence", /^(?:driving licen[cs]e|driver['’]?s licen[cs]e|körkort)$/iu],
  ["references", /^(?:references?|referees|referenser|referens)$/iu],
  [
    "work",
    /^(?:(?:work |professional |relevant |selected |previous )?(?:experience|employment|history)|work history|career|(?:selected |personal |side )?projects|assignments|erfarenhet(?:er)?|(?:arbetslivs|arbets|yrkes)erfarenhet|anställningar|tidigare anställningar|uppdrag|projekt)$/iu,
  ],
  [
    "other",
    /^(?:education|utbildning(?:ar)?|summary|profile|about(?: me)?|om mig|profil|sammanfattning|certifications?|certificates|certifikat|certifieringar|courses|kurser|publications|awards|volunteering|volunteer work|ideellt arbete|contact|kontakt|meriter|achievements|personal|personligt|övrigt|other)$/iu,
  ],
];

const sectionNamed = (name: string): Section | null =>
  HEADINGS.find(([, re]) => re.test(name))?.[0] ?? null;

const BULLET = /^\s*(?:##|[-–*•·▪◦‣●○■□➢►]|\d{1,2}[.)])\s+/u;

function headingOf(line: string): Section | null {
  if (line.length > 60) return null;
  const name = line
    .replace(BULLET, "")
    .replace(/[\s:_–—-]+$/u, "")
    .trim();
  return name.split(/\s+/).length <= 5 ? sectionNamed(name) : null;
}

/** Short, capitalised and unpunctuated, as a heading this file does not know would be. */
const HEADING_LIKE = /^\p{Lu}[^.,;!?\n]{1,40}$/u;

interface Line {
  start: number;
  text: string;
  section: Section;
}

function linesOf(text: string, hits: Hit[]): Line[] {
  const all = text.split("\n");
  const starts: number[] = [];
  let offset = 0;
  for (const line of all) {
    starts.push(offset);
    offset += line.length + 1;
  }
  const named = all.map(() => 0);
  let at = 0;
  for (const hit of hits) {
    while (at + 1 < all.length && starts[at + 1]! <= hit.start) at++;
    named[at]!++;
  }
  let section: Section = "top";
  return all.map((line, i) => {
    // A new column ends a list of skills, not the hobbies: where a page was wrongly taken for
    // columns, what follows is still theirs, and dropping a skill is the smaller fault.
    if (line === COLUMN_BREAK) {
      if (section !== "interests" && section !== "references" && section !== "licence") {
        section = "other";
      }
    }
    // A heading of its own wording still ends the hobbies: a blank line, then skills under it.
    else if (
      (section === "interests" || section === "licence") &&
      !all[i - 1]?.trim() &&
      HEADING_LIKE.test(line.trim()) &&
      !named[i] &&
      (named[i + 1] ?? 0) >= 2
    ) {
      section = "other";
    }
    const opened = headingOf(line);
    if (opened) section = opened;
    // "Interests: chess" speaks for its own line only.
    const label = /^([^:]{2,40}):\s*\S/.exec(line.replace(BULLET, ""))?.[1]?.trim();
    return { start: starts[i]!, text: line, section: (label && sectionNamed(label)) || section };
  });
}

/** Years, levels and rating dots that a CV writes beside a skill. */
const ANNOTATION =
  /\([^()\n]{0,40}\)|[●○◉◌★☆■□▪▫◼◻]+|(?:[-–—:][ \t]*)?(?<![\p{L}\p{N}])(?:\d{1,2}\+?[ \t]*(?:years?|yrs?|år|months?|månader|mån)|[1-5][ \t]?\/[ \t]?(?:5|10)|expert|advanced|intermediate|basic|beginner|proficient|fluent|(?:mycket )?goda?|grundläggande|avancerad|nybörjare|van)(?![\p{L}\p{N}])/giu;
const bare = (text: string) =>
  text
    .replace(ANNOTATION, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+[-–—:]?[ \t]*$/u, "");

const LIST_GAP =
  /^[\s,;/|&+·•*()-]{0,8}(?:(?:and\/or|och\/eller|and|or|och|eller|samt)\b)?[\s,;/|&+·•*(-]{0,6}$/iu;
const listed = (gap: string) => LIST_GAP.test(bare(gap));

/** The mention is an item of its line: nothing but separators and levels around it. */
const isItem = (before: string, after: string) =>
  /(?:^|[,;|/•·(:&+\t–—]|(?<![\p{L}])(?:and|och)|\s-)\s*$/u.test(bare(`${before}x`).slice(0, -1)) &&
  /^\s*(?:$|[,;|/•·)&+.:]|[-–—](?:\s|$)|(?:and|och)(?![\p{L}]))/u.test(bare(`x${after}`).slice(1));

const LICENCE = /körkort|behörighet|driving|driver['’]?s|licen[cs]e/iu;
/** The consent line under many a CV names the law; it is not work with it. */
const CONSENT =
  /(?<![\p{L}])(?:consent\p{L}*|hereby|härmed|samtyck\p{L}*|godkänner|medger|my personal (?:data|information)|mina (?:person)?uppgifter)(?![\p{L}])/iu;

/**
 * "No experience of", "har aldrig använt", "would like to learn": what may stand between such words
 * and the skill is spelled out, so that "not only Java" and "no problem with Java" are no denial.
 */
const DENIAL =
  /(?<![\p{L}-])(?:no|not|never|don['’]?t|doesn['’]?t|didn['’]?t|haven['’]?t|hasn['’]?t|won['’]?t|can['’]?t|cannot|lack(?:s|ing)?|inte|aldrig|ingen|inget|inga|saknar|ej)(?: (?:experience|knowledge|of|with|in|any|a|the|have|had|know|used?|using|work(?:ed|ing)?|familiar|prior|previous|professional|practical|hands[- ]on|yet|written|write|programmed|done|learne?[dt]|tried|touched|been|erfarenhet|kunskap(?:er)?|vana|av|i|med|om|någon|något|några|har|haft|kan|använt|använda|jobbat|arbetat|jobba|arbeta|programmerat|skrivit|provat|testat|lärt|mig|tidigare|praktisk))* $/iu;
const WISH =
  /(?<![\p{L}])(?:(?:like|want|hope|hoping|eager|wish|keen|looking) to (?:learn|try)|interested in learning|(?:vill|skulle vilja)(?: gärna)? (?:lära(?: mig)?|testa|prova på)) $/iu;
/** "Java: none", "Python (no)", "PHP - 0 years". */
const DENIED_AFTER =
  /^\s*(?:\(\s*(?:no|none|nej|ingen|0)\s*\)|[:–—-]\s*(?:no|none|nej|ingen|inga)(?=\s*(?:$|[,;|.)]))|[:(–—-]?\s*0\s*(?:years?|yrs?|år)(?!\p{L}))/iu;
/** Where one statement ends and another begins. */
const CLAUSE_END = /[.!?]\s|;|(?<![\p{L}])(?:but|however|although|men|dock)(?![\p{L}])/giu;
const LIST_TAIL =
  /(?:[ \t]*(?:[,/&+]|(?<![\p{L}])(?:and|or|nor|och|eller|samt|heller)(?![\p{L}])))+[ \t]*$/iu;

/** Without one of these a sentence can deny nothing, which spares the reading of its list. */
const MAY_DENY = /no|never|n['’]t|inte|aldrig|ing|saknar|ej|lack|learn|try|lära|testa|prova/i;

/** `before` is what stands ahead of the mention in its sentence; `named` the skills in it. */
function denied(before: string, after: string, named: readonly string[]): boolean {
  if (DENIED_AFTER.test(after)) return true;
  if (!MAY_DENY.test(before)) return false;
  let clause = before.split(CLAUSE_END).at(-1)!;
  // "Ingen erfarenhet av Docker eller AWS" denies both.
  for (let items = 0; items < 12; items++) {
    // Only the end is looked at: the pattern would try every place of a longer text.
    const tail = LIST_TAIL.exec(clause.slice(-16));
    if (!tail) break;
    const rest = clause.slice(0, clause.length - tail[0].length);
    const item = named.find((name) => rest.endsWith(name));
    if (!item) break;
    clause = rest.slice(0, rest.length - item.length);
  }
  clause = clause.replace(/[ \t]+/g, " ");
  return DENIAL.test(clause) || WISH.test(clause);
}

/** A street with its number, a post code or an "Address:" label: the words there are places. */
const ADDRESS =
  /^\W*(?:home |postal )?(?:address|adress)\s*:|(?:street|road|avenue|gatan?|vägen)\s+\d|(?<!\d)\d{3} \d{2} \p{Lu}\p{Ll}/iu;

/** Words that a skills list does not turn into a skill. */
function vetoed(slug: string, before: string, after: string, around: string): boolean {
  switch (slug) {
    case "c":
      return (
        LICENCE.test(before) ||
        /(?<![\p{L}])[ABD],\s*$/u.test(before) ||
        /^\s*[,/]\s*CE/.test(after)
      );
    case "spring":
      return /^\s*['’]?(?:19|20)?\d\d\b/.test(after);
    case "gdpr":
      return CONSENT.test(around);
    case "mcp":
      return /MCSA|MCSE|MCTS|MCITP|certifi|Microsoft/i.test(before + after);
    case "express":
      return /(?:American|DHL|Pizza)\s+$/.test(before);
    case "dbt":
      return /\bkbt\b|terapi|therapy/i.test(before + after);
    case "microsoft-office":
    case "excel":
      return /^\s+(?:at|in) (?!\p{Lu})/u.test(after);
    default:
      return false;
  }
}

/** Ad rules that ask for an employer's phrasing, as a person would write the same words. */
const CV_RULES: Readonly<Record<string, (m: Mention, cv: (m: Mention) => boolean) => boolean>> = {
  // "Moved the site to React" is no verb.
  react: (m, ad) =>
    ad(m) || (m.raw === "React" && !/^\s+(?:to|quickly|fast|when|accordingly)\b/i.test(m.after)),
  // "Reports in Excel with pivot tables".
  excel: (m, ad) => ad(m) || (m.raw === "Excel" && !/^\s+(?:at|in)\b/i.test(m.after)),
  c: (m, ad) =>
    ad(m) ||
    (!LICENCE.test(m.before) &&
      !/^\s*[-&.:]/.test(m.after) &&
      /(?<![\p{L}])(?:in|i|with|med)\s+$/iu.test(m.before)),
  express: (m, ad) => ad(m) || (m.raw === "Express" && m.inAd(JS)),
  nodejs: (m, ad) => ad(m) || (m.raw === "Node" && m.inAd(JS)),
  // The ad rule drops every mention near "recruitment" or "application", which a CV's work has.
  gdpr: () => true,
  go: (m, ad) => ad(m) || asLanguage(m),
};

/** Names of companies too, so a line can name them as an employer and not as a skill. */
const VENDORS = new Set(
  (
    "adobe aruba aws cisco citrix cloudflare cockroachdb couchbase crowdstrike databricks datadog docker elasticsearch " +
    "figma fortinet github gitlab heroku hubspot ifs jamf juniper mongodb mulesoft neo4j netapp new-relic nvidia okta " +
    "oracle-database postman qlik redis salesforce sap servicenow snowflake splunk supabase tableau unity vercel " +
    "vmware wso2"
  ).split(" "),
);
const ROLE =
  /engineer|developer|consultant|architect|manager|analyst|intern\b|trainee|administrator|technician|specialist|designer|scientist|\blead\b|utvecklare|konsult|ingenjör|arkitekt|analytiker|tekniker|praktikant|chef\b/i;
const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/;
const COMPANY_FORM =
  /^\s+(?:AB|Inc|Ltd|GmbH|LLC|Corp|Corporation|Labs)(?![\p{L}-])(?!\s+test)|^\s+(?:Sweden|Sverige)(?![\p{L}])/u;

const AT = /(?:(?<![\p{L}])(?:hos|at)|@)\s+$/iu;
const GOOD_AT = /(?:good|skilled|experienced|proficient|great|expert|adept|excellent)\s+at\s+$/i;

interface Place {
  slug: string;
  before: string;
  after: string;
  /** The line and its neighbours. */
  around: string;
  section: Section;
  /** No skill on the line but names that companies have. */
  alone: boolean;
}

function isEmployer({ slug, before, after, around, section, alone }: Place): boolean {
  if (COMPANY_FORM.test(after)) return true;
  // "Barista at Java Kaffe": the first word of an employer's name.
  const named = /^[ \t]+(\p{Lu}[\p{L}'’-]*)/u.exec(after)?.[1];
  if (named && !ALIAS_NAMES.has(named.toLowerCase()) && AT.test(before) && !GOOD_AT.test(before)) {
    return true;
  }
  if (!VENDORS.has(slug) || section === "skills") return false;
  if (/^['’]s(?![\p{L}])/u.test(after)) return true;
  if (AT.test(before) && !GOOD_AT.test(before)) return true;
  if (/(?<![\p{L}])på\s+$/iu.test(before) && ROLE.test(before)) return true;
  // "Senior consultant, Oracle" or "Oracle | 2015–2018": the name stands where an employer does.
  return (
    alone &&
    (ROLE.test(around) || YEAR.test(around)) &&
    /(?:^|[,|–—]|\s-)\s*$/u.test(before) &&
    /^\s*(?:$|[,|–—(]|-\s|(?:19|20)\d\d)/.test(after)
  );
}

const ALIAS_NAMES = new Set(
  Object.values(ALIASES).flatMap((list) => list.toLowerCase().replaceAll("=", "").split("|")),
);
const HOST =
  /^(?:[\p{L}\p{N}-]+\.)+(?:com|se|io|dev|org|me|app|nu|eu|uk|de|no|dk|fi|info|xyz|tech|page|site|example)(?=$|[/:?#])/iu;
const HOST_WITH_PATH = /^(?:[a-z0-9-]+\.)+(?:net|ai|co)\//;

/** Part of an address: a link, an e-mail, a host written without a scheme. */
function isLink(line: string, start: number, end: number): boolean {
  let from = start;
  while (from > Math.max(0, start - REACH) && !/[\s|,;<>()[\]]/.test(line[from - 1]!)) from--;
  let to = end;
  while (to < Math.min(line.length, end + REACH) && !/[\s|,;<>()[\]]/.test(line[to]!)) to++;
  return isAddress(line.slice(from, to).replace(/[.:!?]+$/, ""));
}

/** A link, an e-mail address, a handle or a host. */
function isAddress(chunk: string): boolean {
  if (/:\/\/|^www\.|[^\s@]@[\p{L}\p{N}.-]+\.\p{L}{2,}|^@[\w.-]+$/iu.test(chunk)) return true;
  if (ALIAS_NAMES.has(chunk.split("/")[0]!.toLowerCase())) return false;
  return HOST.test(chunk) || HOST_WITH_PATH.test(chunk);
}

/** Swedish personal and co-ordination numbers, a birth date after its words, a Skype name. */
const PERSONAL = [
  /(?<![\p{N}])(?:19|20)?\d\d(?:0[1-9]|1[0-2])(?:[0-2678]\d|[39][01])[-+]?\d{4}(?![\p{N}])/gu,
  /(?<=(?<![\p{L}])(?:born|född|date of birth|födelsedatum|birth date)[ \t]*:?[ \t]*)(?:\d{1,4}[-./ ]\d{1,2}[-./ ]\d{1,4}|\d{1,2}[ \t]+\p{L}+[ \t]+\d{4}|\d{4,8})/giu,
  /(?<=(?<![\p{L}])skype[ \t]*:?[ \t]*)[\p{L}\p{N}_.:-]+/giu,
];

/** What of the head of a CV has no place in a quoted line, as [from, to). */
function personalIn(line: string): (readonly [number, number])[] {
  const spans = PERSONAL.flatMap((re) =>
    [...line.matchAll(re)].map((m) => [m.index, m.index + m[0].length] as const),
  );
  for (const m of line.matchAll(/[^\s|,;<>()[\]]+/g)) {
    const chunk = m[0].replace(/[.:!?]+$/, "");
    // "Socket.io" and "Draw.io" are tools: a bare name of that kind is left to stand.
    const tool = /^[^/@:]+\.(?:io|app|tech|page)$/i.test(chunk) && !/^www\./i.test(chunk);
    if (!tool && isAddress(chunk)) spans.push([m.index, m.index + chunk.length]);
  }
  return spans;
}

/** "GitHub: github.com/kim" and "GitHub: kimex" head a link; they name no skill. */
const isLinkLabel = (slug: string, after: string, section: Section) =>
  /^(?:github|gitlab|bitbucket)$/.test(slug) &&
  (/^\s*[:|–-]?\s*(?:https?:|www\.|github\.|gitlab\.|bitbucket\.|@\w)/i.test(after) ||
    (section === "top" && /^\s*:\s*[\w.-]+\s*(?:$|[|·•])/.test(after)));

/** A month and year range such as "01.2019 – 03.2021" has the shape of a phone number. */
const DATES = /^(?:\(?(?:0?[1-9]|1[0-2]|(?:19|20)\d\d)\)?(?:[\s./–-]+|$))+$/;

/** The line as shown, without contact and personal details, and where the mention [from, to) stands in it. */
function shown(line: string, from: number, to: number): Pick<FoundSkill, "line" | "at"> {
  const contacts = findContacts(line)
    .map((c) => [c.index, c.index + c.length] as const)
    .filter(([a, b]) => !(YEAR.test(line.slice(a, b)) && DATES.test(line.slice(a, b).trim())))
    .concat(personalIn(line))
    .filter(([a, b]) => b <= from || a >= to)
    .sort((a, b) => a[0] - b[0]);
  const without = (start: number, end: number) => {
    let out = "";
    let at = start;
    for (const [a, b] of contacts) {
      if (b <= at || a >= end) continue;
      out += line.slice(at, Math.max(at, a));
      at = Math.max(at, b);
    }
    return (out + line.slice(at, Math.max(at, end))).replace(/\s+/g, " ");
  };
  let before = without(0, from).replace(BULLET, "").trimStart();
  const mention = line.slice(from, to).replace(/\s+/g, " ");
  let after = without(to, line.length).trimEnd();
  const room = SNIPPET_MAX_LENGTH - mention.length - 2;
  if (before.length + after.length > room) {
    const lead = Math.min(before.length, Math.max(room >> 1, room - after.length));
    if (lead < before.length) {
      before = `…${before.slice(before.length - lead).replace(/^\S* /, "")}`;
    }
    if (after.length > room - lead) {
      after = `${after.slice(0, Math.max(0, room - lead)).replace(/ \S*$/, "")}…`;
    }
  }
  return { line: before + mention + after, at: [before.length, before.length + mention.length] };
}

/**
 * A line that the next one continues: running text or a list broken by the margin. One skill on
 * each line ("AWS", "Lambda") is neither.
 */
const runsOn = (line: string, next: string) =>
  (line.trim().split(/\s+/).length >= 4 || line.includes(",")) &&
  !/[.:;!?]\s*$/.test(line) &&
  !BULLET.test(next) &&
  headingOf(next) === null;

function joinWrapped(text: string): string {
  const lines = text.split("\n");
  return lines
    .map((line, i) =>
      i + 1 === lines.length ? line : line + (runsOn(line, lines[i + 1]!) ? " " : "\n"),
    )
    .join("");
}

/** A job or a sentence says more than a bare list, and both say more than a headline. */
function telling({ section, text }: Line): number {
  if (section === "licence") return 0;
  if (section === "skills") return 3;
  const words = text.trim().split(/\s+/).length;
  if (words >= 6) return section === "top" ? 2 : 4;
  return section === "top" ? 1 : 2;
}

/** Longer than any address, and than the lines worth trying as one. */
const ADDRESS_LINE = 120;

/**
 * One space or tab where there were many, one empty line where there were many. Pasted text can
 * hold any number, which some patterns would take seconds over.
 */
const tidy = (text: string) =>
  text.replace(/[^\S\n\f]{2,}/g, "\t").replace(/\n(?:[ \t]?\n){2,}/g, "\n\n");

function hitsOf(text: string): Hit[] {
  const seen = new Map<string, number>();
  return findHits(text).filter((hit) => {
    const count = (seen.get(hit.slugs[0]!) ?? 0) + 1;
    seen.set(hit.slugs[0]!, count);
    return count <= MAX_MENTIONS;
  });
}

/** The skills a CV names, in the order they stand in it, each with its most telling line. */
export function extractCv(input: string): FoundSkill[] {
  const text = tidy(cleanText(input.slice(0, MAX_CHARS)));
  const all = hitsOf(text);
  const lines = linesOf(text, all);
  const joined = joinWrapped(text);
  const lineAt = (at: number) => {
    let [low, high] = [0, lines.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lines[middle]!.start <= at) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  /** The lines beside a mention, as far as matters. */
  const around = (i: number, hit: Hit, back = 1) => {
    const next = lines[Math.min(i + 1, lines.length - 1)]!;
    return text.slice(
      Math.max(lines[Math.max(0, i - back)]!.start, hit.start - 2 * REACH),
      Math.min(next.start + next.text.length, hit.end + REACH),
    );
  };
  const names = [...new Set(all.map((h) => text.slice(h.start, h.end)))];
  const addresses = new Set(
    lines.filter((l) => l.text.length <= ADDRESS_LINE && ADDRESS.test(l.text)),
  );
  /** Denied, or part of an address; read over the wraps, as the sentence runs. */
  const unclaimed = (hit: Hit) => {
    const from = Math.max(0, hit.start - REACH);
    const before = joined.slice(from, hit.start);
    const sentence = before.slice(before.lastIndexOf("\n") + 1);
    const named = names.filter((name) => sentence.includes(name));
    return (
      addresses.has(lines[lineAt(hit.start)]!) ||
      denied(sentence, joined.slice(hit.end, hit.end + 30).split("\n")[0]!, named)
    );
  };

  // Lines that name a skill no company is called: a vendor's name there is part of a list.
  const stacked = new Set(all.filter((h) => !VENDORS.has(h.slugs[0]!)).map((h) => lineAt(h.start)));
  const hits: Hit[] = [];
  for (const hit of all) {
    const i = lineAt(hit.start);
    const { start, text: line, section } = lines[i]!;
    if (section === "interests" || section === "references") continue;
    const before = line.slice(Math.max(0, hit.start - start - REACH), hit.start - start);
    const after = line.slice(hit.end - start, hit.end - start + REACH);
    const slug = hit.slugs[0]!;
    const alone = !stacked.has(i);
    if (
      unclaimed(hit) ||
      isLink(line, hit.start - start, hit.end - start) ||
      isLinkLabel(slug, after, section) ||
      vetoed(slug, before, after, around(i, hit, 3)) ||
      isEmployer({ slug, before, after, around: around(i, hit), section, alone })
    ) {
      continue;
    }
    const ad = hit.rule;
    const adapted = CV_RULES[slug];
    if (ad) {
      if (section === "licence") continue;
      if (adapted) hit.rule = (m) => adapted(m, ad);
      // In a list of what one knows, "C", "Go" or "Word" as an item of its own is the skill.
      if (section === "skills" && isItem(before, after)) hit.accepted = true;
    }
    hits.push(hit);
  }
  judge(text, hits, { listed, after: bare, reach: 40, rounds: 4 });

  // "Moved from Java to Go", "a bot in Go with PostgreSQL": the rest of the line settles it.
  const accepted = new Map<number, Set<string>>();
  for (const hit of hits) {
    if (!hit.accepted) continue;
    const i = lineAt(hit.start);
    const found = accepted.get(i) ?? new Set<string>();
    for (const slug of hit.slugs) found.add(slug);
    accepted.set(i, found);
  }
  for (const hit of hits) {
    const slug = hit.slugs[0]!;
    if (hit.accepted || (slug !== "go" && slug !== "oracle-database")) continue;
    const i = lineAt(hit.start);
    const { start, text: line } = lines[i]!;
    const after = line.slice(hit.end - start, hit.end - start + 20);
    if (/^-to\b|^\s+(?:to|the|for|above|beyond|live|ahead)\b/i.test(after)) continue;
    const others = [...(accepted.get(i) ?? [])];
    const written =
      slug === "go" &&
      /(?<![\p{L}])in $/iu.test(
        line.slice(Math.max(0, hit.start - start - 4), hit.start - start),
      ) &&
      /^ (?:with|and|using|och|med)(?![\p{L}])/iu.test(after);
    const family = slug === "go" ? LANGUAGES : DATABASES;
    hit.accepted = others.some((o) => o !== slug && (written || family.has(o)));
  }

  const wrapped = hitsOf(joined).filter((hit) => {
    const { section } = lines[lineAt(hit.start)]!;
    return (
      !hit.rule &&
      text.slice(hit.start, hit.end).includes("\n") &&
      section !== "interests" &&
      section !== "references" &&
      !unclaimed(hit)
    );
  });

  const scores = new Map<Line, number>();
  const found = new Map<string, { first: number; score: number; skill: FoundSkill }>();
  for (const hit of [...hits.filter((h) => h.accepted), ...wrapped].sort(
    (a, b) => a.start - b.start,
  )) {
    const line = lines[lineAt(hit.start)]!;
    const score = scores.get(line) ?? telling(line);
    scores.set(line, score);
    for (const slug of hit.slugs) {
      const current = found.get(slug);
      if (current && current.score >= score) continue;
      const end = lines[lineAt(hit.end - 1)]!;
      const from = Math.max(line.start, hit.start - 2 * REACH);
      const whole = text
        .slice(from, Math.min(end.start + end.text.length, hit.end + 2 * REACH))
        .replaceAll("\n", " ");
      const view = shown(whole, hit.start - from, hit.end - from);
      found.set(slug, { first: current?.first ?? hit.start, score, skill: { slug, ...view } });
    }
  }
  return [...found.values()].sort((a, b) => a.first - b.first).map((f) => f.skill);
}
