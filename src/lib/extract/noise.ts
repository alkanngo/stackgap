/**
 * Sentences that mention a technology without asking for it: facts about the company, links,
 * product blurbs, recruitment legalese, lists of departments. Applied only to mentions with no
 * requirement evidence, so a requirement section or cue always wins.
 */

const bounded = (patterns: string) => new RegExp(`(?<![\\p{L}])(?:${patterns})(?![\\p{L}])`, "iu");

/** Never about the job, whatever else the sentence says. */
const FACTS = bounded(
  [
    // Community and social proof, follow-us links.
    "(?:github|gitlab) stars|stars on (?:github|gitlab)|[\\d.,]+[km+]* (?:stars|downloads|followers)",
    "follow us|find us on|följ oss|hitta oss på|check out our|visit our|läs mer om oss",
    // Funding and history.
    "series [a-f]|seed round|backed by|investors|valuation|founded in|grundades|headquartered",
    "live on (?:github|hugging ?face)",
    // The colleagues one would sit next to.
    "alongside (?:[\\p{L}]+,? ){0,6}(?:engineers|developers)",
    // Mergers, and where colleagues happen to come from.
    "acquired by|merger|during (?:this|the) transition|(?:engineers|colleagues) (?:switched|came|joined) from",
    // Screening notices.
    "(?:artificial intelligence|machine learning|ai)\\b.{0,80}\\b(?:(?:your|job|review|screen) applications?|candidates?|recruitment process|hiring process)",
    "(?:(?:your|job) applications?|candidates?)\\b.{0,80}\\b(?:artificial intelligence|machine learning)",
  ].join("|"),
);

/** Describes what the company or its product is. A sentence about the stack overrides these. */
const BLURB = bounded(
  [
    "we(?:['’]re| are) (?:a|an|the)\\b.{0,80}\\b(?:company|consultancy|platform|provider|agency|firm|leader)",
    "vi är (?:ett|en|sveriges|nordens)\\b.{0,80}(?:företag|bolag|byrå|leverantör|aktör|koncern)",
    "(?:company|platform|business) that (?:helps|supports|enables|delivers|provides|offers|powers|protects)",
    "consulting company|konsultbolag",
    "vi bidrar med kompetens|we (?:enable|empower) (?:them|our clients|businesses|organi[sz]ations)",
    "our .{0,60}\\b(?:is|are) (?:the )?(?:only|leading|first|trusted)|(?:the )?world(?:['’]s)? (?:leading|first|only|most)",
    "thousands of (?:customers|companies|organi[sz]ations|teams)|millions of (?:users|developers|people)",
    "fortune \\d+|worldwide|teams (?:around the world )?depend on|used by",
    "is now (?:in (?:private|public) preview|generally available|available)|is available (?:on|across)",
    "(?:is|are) committed to|the era of|the future of|customers rely on|helps? organi[sz]ations",
    "apps? (?:on|for) (?:every|all) (?:major )?platforms?|^behind the",
  ].join("|"),
);

const STACK = bounded(
  // "full-stack platform" is marketing, not a list of tools.
  "(?:our|tech|technical|technology) stack|stack:|we use|we work with|built (?:in|with|on)|written (?:\\p{L}+ )?in|fluency|proficien\\p{L}*|experience|skills|coding|build(?:ing)?|the role|" +
    "our (?:technologies|tools)|technologies:|" +
    "you|you['’](?:ll|re|ve)|your|vi använder|vi arbetar (?:med|i)|vi jobbar (?:med|i)|du|din|ditt|dina",
);

/** "Teams in Product, Compliance, Machine Learning": departments, not skills. */
const DEPARTMENTS =
  /\bteams? (?:in|including|such as|like)\b.*\b(?:Product|Compliance|Marketing|Sales|Legal|Finance|Operations|Design|Support)\b\s*,/u;

/** Headings under which the employer talks about itself or what it gives. */
export const SELF_HEADING =
  /^(?:about (?!you\b|the (?:role|job|position|team|opportunity)\b|this\b|your\b)|who we are$|our (?:company|story|mission)|om (?!dig\b|rollen\b|tjänsten\b|jobbet\b|uppdraget\b|teamet\b|arbetet\b)|vilka vi är|benefits|perks|what we offer|we offer|(?:det )?vi erbjuder|vad vi erbjuder|förmåner|compensation)/i;

export function isNoise(sentence: string, self: boolean, company: string | null): boolean {
  if (FACTS.test(sentence) || DEPARTMENTS.test(sentence)) return true;
  if (STACK.test(sentence)) return false;
  return self || BLURB.test(sentence) || isAboutCompany(sentence, company);
}

/** The employer as subject: "Acme is …", "the Acme platform protects …", "Acme products". */
function isAboutCompany(sentence: string, company: string | null): boolean {
  if (!company) return false;
  const name = company
    .replace(/[\s,]+(?:ab|aktiebolag|inc|ltd|llc|gmbh)\.?(?:\s*\(publ\.?\))?$/i, "")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (name.length < 3) return false;
  return new RegExp(
    `(?<![\\p{L}])${name}(?:['’]s)?(?:\\s+\\p{Lu}[\\p{L}]*){0,4}\\s+(?:platform\\s+)?(?:is|helps|protects|provides|offers|powers|enables|delivers|empowers|är|erbjuder|levererar|hjälper)(?![\\p{L}])`,
    "iu",
  ).test(sentence);
}
