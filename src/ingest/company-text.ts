/**
 * What an ad says about the employer rather than about the job. A sentence that stands in many of
 * one company's ads with different titles is the company's own text, and a skill named only there
 * is not counted, unless the sentence asks for tools or says which are used. Sentences that name
 * a person with their role are never evidence, and neither is the employer's name as the subject
 * of its own sentence ("Acme values ...") as a mention of its product.
 *
 * The sentences are taken out of the text before the extractor reads it, so that the extractor
 * itself gives the same result for the same text. Everything here lives in memory for one fetch.
 */
import type { ExtractedSkill } from "../contract";
import { extract, sentencesOf } from "../lib/extract";
import { ownProducts } from "../lib/extract/employer";
import { headingOf } from "../lib/extract/sections";

/** A sentence of fewer words is a bullet or a heading: it says too little to be anyone's text. */
const MIN_WORDS = 4;
/** Company text: in this many ads of different titles, or in most of a smaller company's. */
const MANY_TITLES = 5;
const FEW_TITLES = 3;
const MOST = 0.8;

interface Ad {
  company: string;
  title: string;
  text: string;
}

/** Letters only: case, digits and punctuation differ between copies of one sentence. */
const normal = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, " ")
    .trim();

/** One role in several grades or places is one title. */
const roleOf = (title: string) =>
  normal(title.replace(/\([^)]*\)|\[[^\]]*\]/g, " "))
    .replace(/(?<!\p{L})(?:senior|sr|junior|jr|staff|principal|lead|ii|iii|iv|i)(?!\p{L})/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The line breaks that the extractor puts back into a list collapsed to one paragraph. */
const unfold = (text: string) =>
  text.replace(/\r\n?/g, "\n").replace(/([.:!?])[ \t]?- (?=\p{Lu})/gu, "$1\n- ");

const BULLET = /^\s*(?:[-*•·▪◦‣–]|\d{1,2}[.)])\s/u;

/** The text in sentences, as the extractor cuts it, each with its section and its line's kind. */
const sentences = (text: string) =>
  sentencesOf(text).map((s) => ({
    ...s,
    value: text.slice(s.start, s.end),
    item: BULLET.test(text.slice(text.lastIndexOf("\n", s.start - 1) + 1, s.end)),
  }));

const key = (company: string, sentence: string) => `${company.toLowerCase()}\n${normal(sentence)}`;

const isLong = (sentence: string) => normal(sentence).split(" ").length >= MIN_WORDS;

/** The sentences that are a company's own text, among the ads of one fetch. */
export function companyTexts(ads: readonly Ad[]): ReadonlySet<string> {
  const titles = new Map<string, Set<string>>();
  const found = new Map<string, { company: string; roles: Set<string> }>();
  for (const ad of ads) {
    const company = ad.company.toLowerCase();
    const role = roleOf(ad.title);
    titles.set(company, (titles.get(company) ?? new Set()).add(role));
    for (const { value } of sentences(unfold(ad.text))) {
      if (!isLong(value)) continue;
      const id = key(ad.company, value);
      const entry = found.get(id) ?? { company, roles: new Set<string>() };
      entry.roles.add(role);
      found.set(id, entry);
    }
  }
  const own = new Set<string>();
  for (const [id, { company, roles }] of found) {
    const all = titles.get(company)!.size;
    if (roles.size >= MANY_TITLES || (roles.size >= FEW_TITLES && roles.size >= MOST * all)) {
      own.add(id);
    }
  }
  return own;
}

/** Hiring, legal and privacy notices ask nothing of the applicant's skills, however worded. */
const NOTICE =
  /(?<![\p{L}])(?:equal (?:employment )?opportunit\p{L}+|hiring process|recruit(?:ment|ing) process|your (?:application|candidacy)|applications? (?:are|will)|screen\p{L}* (?:applications|candidates)|candidates? (?:data|information|privacy)|export control\p{L}*|privacy (?:notice|policy))(?![\p{L}])/iu;
/** The company praising itself: who buys from it, what it plugs into, how its people feel. */
const BRAG =
  /(?<![\p{L}])(?:customers include|notable customers|trusted by|integrating seamlessly|Fortune \d{2,}|used daily across|share a passion|examples include|enhance your skills|prior experience at|무제한)(?![\p{L}])/iu;
/** Wording that asks the applicant for something. */
const ASKS =
  /(?<![\p{L}])(?:(?:(?<!(?:user|customer|consumer|developer|employee|candidate) )experienced?|proficien\p{L}+|knowledge|familiar(?:ity)?|expertise|expert|skilled|fluen(?:t|cy)|background|hands[- ]on|understanding|comfortable) (?:\p{L}+ )?(?:with|in|of|using|on|building|writing)|(?!(?:user|customer|consumer|developer|employee|candidate|their) )\p{L}+ experience|experience\b.{0,40}\b(?:required|preferred)|years of|you (?:have|bring|know)|you['’]ve (?:built|used|worked|shipped)|ability to|you(?:['’]ll| will) (?:build|ship|design|develop|work with|use|own|lead|partner)|partner with (?:our|the)|(?:strong|solid|deep|proven) .{0,40}(?:skills|experience|knowledge)|track record|certifications?|looking for (?:people|someone|engineers|candidates) who (?:use|have|know|can|are fluent)|a (?:strong )?plus|nice to have|erfarenhet|kunskap\p{L}*|du (?:har|kan|behärskar))(?![\p{L}])/iu;
/**
 * A closing invitation: "if you are passionate about X, we'd love to hear from you". Enthusiasm
 * asks for no skill. It stays evidence only when it also names experience.
 */
const INVITATION =
  /(?<![\p{L}])(?:we(?:['’]d| would) (?:love|like|want) to (?:hear from|meet|talk to|speak with|chat with) you|come (?:and )?join us|encourage you to apply|if you(?:['’]re| are) (?:\p{L}+ ){0,3}(?:passionate|excited|motivated|eager|enthusiastic|interested|curious))(?![\p{L}])/iu;
const NAMED_EXPERIENCE = /(?<![\p{L}])experience (?:with|in|of|using|building)(?![\p{L}])/iu;
/** The company's voice, and the wording that still asks something of the reader in it. */
const WE = /(?<![\p{L}])(?:we|our|us)(?![\p{L}])/iu;
const PLAIN_DEMAND =
  /(?<![\p{L}])(?:you (?:have|bring|know)|experience (?:with|in|of|using|building)|knowledge of|years of|looking for (?:people|someone|engineers|candidates) who)(?![\p{L}])/iu;
/** A sentence about the tools the work is done with. */
const STACK =
  /(?<![\p{L}])(?:(?:our|the) (?:(?:current|core|main) )?(?:(?:tech|technology|technical) )?stack|tech stack|stack:|technologies:|tools:|we (?:use|work with|deploy|build (?:with|in|on)|collaborate .{0,60}?(?:over|using|through|via))|(?:development|engineering) teams? (?:at \p{L}+ )?(?:believe in|practi[sc]e)|our (?:tools|technologies|codebase|ci(?:\/cd)?)|written in|built (?:in|with) \p{Lu}|vi använder|vi arbetar (?:med|i)|vi jobbar (?:med|i))(?![\p{L}])/iu;
/** Fields and ways of working: a list of them alone is how a company describes what it sells. */
const CONCEPTS = new Set([
  "ai-agents",
  "llm",
  "machine-learning",
  "generative-ai",
  "observability",
  "devsecops",
  "zero-trust",
  "agile",
  "deep-learning",
  "reinforcement-learning",
  "computer-vision",
  "distributed-systems",
]);
const LIST = 3;

const skillsIn = (sentence: string) => extract({ title: "", text: sentence });
const namesSkill = (sentence: string) => skillsIn(sentence).length > 0;

/** An imperative that asks for something: "Understand modern AI systems". */
const IMPERATIVE = /^[\s\-*•·]*(?:understand|have|know|bring|master)(?![\p{L}:])/iu;
/** A list item that speaks of the company and not of the job. */
const COMPANY_VOICE =
  /^[\s\-*•·]*our(?![\p{L}])|(?<![\p{L}])(?:we|our (?:platform|product|customers|mission|company|values|people)|benefits?|swag)(?![\p{L}])/iu;

interface Sentence {
  value: string;
  section: string;
  /** Whether its line is an item of a list. */
  item: boolean;
}

/** True when a repeated sentence still says something about the job. */
export function describesTheJob({ value, section, item }: Sentence, company: string): boolean {
  if (NOTICE.test(value) || BRAG.test(value) || employerSubject(company).test(value)) {
    return false;
  }
  if (pitches(company).test(value) && !/(?<![\p{L}])you(?:r)?(?![\p{L}])/iu.test(value)) {
    return false;
  }
  if (INVITATION.test(value) && !NAMED_EXPERIENCE.test(value)) return false;
  // Prose in the company's voice that names only fields and ways of working describes the company.
  const skills = skillsIn(value);
  const onlyConcepts = skills.length > 0 && skills.every((s) => CONCEPTS.has(s.slug));
  if (!item && onlyConcepts && WE.test(value) && !PLAIN_DEMAND.test(value)) return false;
  if (STACK.test(value) || ASKS.test(value) || IMPERATIVE.test(value)) return true;
  // A list item of the job: a duty or a demand, unless the employer is talking about itself.
  if (item && section !== "self") {
    const name = normal(company.replace(LEGAL_FORM, ""));
    if (!COMPANY_VOICE.test(value) && !` ${normal(value)} `.includes(` ${name} `)) return true;
  }
  const tools = skills.filter((s) => !CONCEPTS.has(s.slug));
  return tools.length >= LIST && /[,/]/.test(value);
}

const LEGAL_FORM = /[\s,]+(?:ab|aktiebolag|inc|ltd|llc|gmbh|group|labs|sweden)\.?$/i;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Acme values ...", "At Acme, we ...", "Acme is ...": the company speaking of itself. */
function employerSubject(company: string): RegExp {
  let name = company.trim();
  while (LEGAL_FORM.test(name)) name = name.replace(LEGAL_FORM, "");
  const names = [...new Set([company.trim(), name])].map(escape).join("|");
  return new RegExp(
    `^[\\s\\-*•·]*(?:(?:and|so|today),? )?(?:(?:here )?at (?:${names}), |(?:every|each|the) (?:${names}) employee|(?:${names})(?:,? inc\\.?)? (?:is|are|was|has|values|helps|offers|provides|believes|enables|empowers|delivers|builds|develops|powers|gives|makes|strives|celebrates|supports|operates|continues|serves|brings|invests|unites|will|does|hires|considers|and its)(?![\\p{L}]))`,
    "iu",
  );
}

/** "Unlike others, Acme offers ...": a product pitch wherever the name stands. */
function pitches(company: string): RegExp {
  let name = company.trim();
  while (LEGAL_FORM.test(name)) name = name.replace(LEGAL_FORM, "");
  return new RegExp(
    `, (?:${escape(name)}) (?:offers|provides|delivers|gives|lets|makes|enables)(?![\\p{L}])`,
    "iu",
  );
}

const NAME = String.raw`\p{Lu}[\p{Ll}'’-]+(?:\p{Lu}\p{Ll}+)?(?:\s+(?:(?:van|von|de|der|af|del|da|di|le|la)\s+)?(?:\p{Lu}\.\s*)*\p{Lu}[\p{Ll}'’-]+(?:\p{Lu}\p{Ll}+)?)+`;
const ROLE = String.raw`(?:CEO|CTO|CIO|COO|CFO|CPO|CSO|CMO|Chief \p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)? Officer|[Cc]o-?[Ff]ounder|[Ff]ounder|[Hh]iring [Mm]anager|President|Chairman)s?`;
/** Capitalised words that follow a role and are no name. */
const NOT_A_NAME =
  /(?<![\p{L}])(?:Office|Officer|Team|Engineering|Engineer|Associate|Intern|Program|Programme|Support|Success|Operations|Product|Data|Cloud|Software|Machine|Artificial|Business|Sales|Marketing|Finance|Strategy|Staff|Chief|Senior|Head|The|Our|This|We|You|And|Of|For|In|At|To|A|An|Full|Stack|Open|Silicon|Valley|New York|San Francisco|Fellowship|Residence|Mentality|Level|Associates|Partners|Community|Network|Summit|Group|Capital|Ventures|Fund|Combinator|General|Counsel|Country|Managers?|Solutions|Consulting|Interviews?|Competency|Rate|Optimization|Conversion|Core|Platform|Digital|Security|Design|Director|Lead|Talent|Technology|Tech|Architect|Insights|Services?|Development|Research|Science|Relations|Experience|Revenue|Growth|Customer|Client|Global|Regional|Infrastructure|Systems|People|Europe|America|Americas|Nordics?|Sweden|Deep|Dive|Intro|Call|Board|Committee|Charge|Point|Operator|Heads?|Banking|Executive|Process|Screen|Round|Transformation)(?![\p{L}])/u;
const PERSON: readonly RegExp[] = [
  new RegExp(
    `(?<![\\p{L}])${ROLE}(?:\\s*(?:,|:|&)\\s*|\\s+and ${ROLE},?\\s+|\\s+of \\p{Lu}[\\p{L}.]+,\\s*|\\s+)(${NAME})`,
    "gu",
  ),
  new RegExp(
    `(${NAME})(?:\\s*[,(–-]\\s*|\\s+is\\s+)(?:(?:our|the|a|an)\\s+)?${ROLE}(?![\\p{L}])`,
    "gu",
  ),
  // A work and its author: “Title” by First Last.
  new RegExp(`[”"]\\s+by (${NAME})`, "gu"),
  // A first name alone is a person when it comes with "our VP of ..." or "I'm ..., ... Founder".
  new RegExp(
    `(\\p{Lu}\\p{Ll}+), (?:our|the company['’]s) (?:VP|Vice President|Head|Director)(?![\\p{L}])`,
    "gu",
  ),
  new RegExp(
    `(?<![\\p{L}])I(?:['’]m| am) (\\p{Lu}\\p{Ll}+),[^.!?]{0,40}?${ROLE}(?![\\p{L}])`,
    "gu",
  ),
  new RegExp(
    `(?<![\\p{L}])(?:[Ll]ed|[Ff]ounded|[Cc]o-[Ff]ounded|[Ss]tarted|[Cc]reated|[Ii]nvented|[Hh]eaded|[Rr]un|[Mm]entored|[Ss]upervised|[Aa]dvised|[Ww]ritten|[Aa]uthored) by (?:(?:our|the|a|an)\\s+)?(?:(?:former|ex-)\\s*)?(${NAME})`,
    "gu",
  ),
];

/** True for a sentence that names a person together with their role. */
export function namesPerson(sentence: string): boolean {
  return PERSON.some((pattern) =>
    [...sentence.matchAll(pattern)].some((found) => !NOT_A_NAME.test(found[1]!)),
  );
}

/** The text without the sentences that `drop` picks; lines stay, so headings keep their reach. */
function without(text: string, drop: (sentence: Sentence) => boolean): string {
  let out = "";
  let at = 0;
  for (const s of sentences(text)) {
    if (!drop(s)) continue;
    out += text.slice(at, s.start);
    at = s.end;
  }
  return out + text.slice(at);
}

const inside = (sentence: string, snippet: string) =>
  normal(sentence).includes(normal(snippet.replace(/^…|…$/g, "")));

/** "PDM" is also a Partner Development Manager: as a system it stands among product-data words. */
const PRODUCT_DATA =
  /(?<![\p{L}])(?:PLM|CAD|product ?data|produktdata|SolidWorks|Windchill|Teamcenter|ENOVIA|ERP|MRP|MES|BOM|PDM[- ]?(?:system|tool|verktyg))/iu;

/** The skills of one ad, read without the company's own text. */
export function skillsOf(ad: Ad, repeated: ReadonlySet<string>): ExtractedSkill[] {
  const full = unfold(ad.text);
  const own = ownProducts(ad.company);
  const read = (body: string) => extract({ title: ad.title, text: body, company: ad.company });
  const whole = read(full);
  /**
   * Reads the text without some sentences. A skill whose quote stays is counted as before: some
   * names are a skill only because of what the rest of the ad says.
   */
  const readWithout = (drop: (sentence: Sentence) => boolean) => {
    const gone = sentences(full).filter(drop);
    const found = read(without(full, drop));
    const slugs = new Set(found.map((s) => s.slug));
    const stays = whole.filter(
      (s) => !slugs.has(s.slug) && !gone.some((sentence) => inside(sentence.value, s.snippet)),
    );
    return [...found, ...stays];
  };
  // Only sentences that name a skill are taken out: a heading removed with them would change what
  // the lines under it mean.
  const companyText = (s: Sentence) =>
    namesPerson(s.value) ||
    (isLong(s.value) &&
      repeated.has(key(ad.company, s.value)) &&
      !headingOf(s.value) &&
      namesSkill(s.value) &&
      !describesTheJob(s, ad.company));
  let skills = readWithout(companyText);
  if (skills.some((s) => own.has(s.slug))) {
    // Another sentence may still ask for the product; its quote and mark are then the evidence.
    const subject = employerSubject(ad.company);
    const others = readWithout((s) => companyText(s) || subject.test(s.value));
    skills = [...skills.filter((s) => !own.has(s.slug)), ...others.filter((s) => own.has(s.slug))];
  }
  return skills.filter(
    (s) =>
      !namesPerson(s.snippet) &&
      (s.slug !== "solidworks-pdm" || PRODUCT_DATA.test(`${ad.title}\n${s.snippet}`)),
  );
}
