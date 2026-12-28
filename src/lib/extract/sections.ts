import type { Requirement } from "../../contract";
import { SELF_HEADING } from "./noise";

/** Headings and inline cues that say whether a mention is required or merely preferred. */

const PREFERRED_HEADING =
  /meriterande|^(?:meriter|meritorious|optional\b|extra (?:plus|meriter|intressant)|det är (?:extra )?(?:intressant|en fördel)|it would be (?:a )?(?:plus|bonus)|plus(?:poäng)?\b|bonus|nice[- ]to[- ]haves?|good to have|preferred|desirable|(?:it(?:'|’)?s |it is )?(?:a )?(?:plus|bonus) if|even better if|extra credit|det är (?:ett )?plus)/i;
const REQUIRED_HEADING =
  /^(?:krav\b|kraven|skallkrav|ska-krav|kravprofil|kvalifikation|kompetenskrav|kompetenser?\b|din (?:bakgrund|profil|kompetens|erfarenhet)|vem är du|vi söker\b|(?:vem )?vi (?:tror|ser) (?:att )?(?:vem )?du|this (?:might|could) be for you|core (?:qualifications|requirements|skills|competenc)|du som söker|du (?:har|ska ha|bör ha|behöver)|om dig|profil(?:en)?\b|för att lyckas|vi förväntar|requirements?|(?:minimum|basic|required|key) (?:qualifications|requirements|skills|experience)|qualifications?|must[- ]haves?|what you(?:(?:'|’)ll| will)? (?:need|bring|have)|what you(?:(?:'|’)?re)? bringing|what we(?:(?:'|’)re| are)? looking for|what we(?:(?:'|’)d)? (?:need|like to see)|who you are|who we(?:(?:'|’)re| are) looking for|about you|you (?:have|bring|are|might be|may be)|your (?:profile|background|experience|skills|qualifications)|skills\b|experience\b|we(?:(?:'|’)d| would) love to hear from you|to be successful|you should apply|ideal candidate)/i;
const OTHER_HEADING =
  /^(?:om (?:oss|rollen|tjänsten|företaget|arbetsplatsen|uppdraget|jobbet|teamet)|arbetsuppgifter|dina arbetsuppgifter|(?:det )?vi erbjuder|vad vi erbjuder|villkor|ansökan|övrigt|så ansöker|rollen|tjänsten|uppdraget|about (?:us|the|our)|company|responsibilities|(?:key|your) responsibilities|what you(?:(?:'|’)ll| will) (?:do|be|work)|in this role|benefits|perks|what we offer|we offer|how to apply|the role|your role|compensation|salary|location|why )/i;

/** `self`: the employer talking about itself or its benefits. */
export type Section = "required" | "preferred" | "other" | "self";

const CATEGORY_HEADING =
  /^(?:front[- ]?end|back[- ]?end|full[- ]?stack|databas(?:es?|er)?|cloud|moln|devops|tools|verktyg|languages|programmeringsspråk|språk|infrastru[ck]tur[e]?|testing|test|data|security|säkerhet|övrigt|other)$/i;

/** Telling words anywhere in a marked heading: "What sets you apart (Preferred)", "Great if you have". */
const PREFERRED_WORDS =
  /(?<![\p{L}])(?:preferred|meriterande|bonus|nice[- ]to[- ]haves?|a plus|merits|extra points|sets you apart|great (?:if|to have)|stand out|you might also)(?![\p{L}])/iu;
const REQUIRED_WORDS =
  /(?<![\p{L}])(?:required|mandatory|must[- ]haves?|you bring|you have)(?![\p{L}])/iu;

const BULLET = /^\s*(?:[-*•·▪◦‣–]|\d{1,2}[.)])\s+/;

/**
 * The section a line opens, or null when it is ordinary content. Lines starting with `## ` come
 * from HTML headings; an unknown one ends the current section.
 */
export function headingOf(line: string): Section | null {
  let text = line.trim();
  const marked = text.startsWith("## ");
  if (marked) text = text.slice(3).trim();
  else if (BULLET.test(text) || text.length > 80 || /[.!,;]$/.test(text)) return null;
  text = text.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s:?*_–-]+$/u, "");
  if (!text || text.split(/\s+/).length > (marked ? 16 : 11)) return null;
  const titled = marked || /:$/.test(line.trim());
  if (PREFERRED_HEADING.test(text) || (titled && PREFERRED_WORDS.test(text))) return "preferred";
  if (SELF_HEADING.test(text)) return "self";
  if (REQUIRED_HEADING.test(text) || (titled && REQUIRED_WORDS.test(text))) return "required";
  if (OTHER_HEADING.test(text)) return "other";
  // "Frontend" or "Databaser" groups a list inside the section it stands in.
  if (CATEGORY_HEADING.test(text)) return null;
  return marked || /:$/.test(line.trim()) ? "other" : null;
}

const PREFERRED_CUE =
  /(?<![\p{L}])(?:meriterande|meriterar|merit\b|ett (?:stort )?plus|stort plus|plus(?:poäng)?(?=\s*(?:[.!,)]|$|om\b|if\b|:))|a (?:big |strong |huge |definite )?plus|is a bonus|are a bonus|a bonus\b|bonus points|bonus if|bonus:|nice[- ]to[- ]haves?|good to have|preferred|preferably|advantage(?:ous)?|beneficial|desirable|an asset|gärna|(?:en |stor )fördel|ideally|helst|önskelista|wish ?list|(?:big|huge) bonus|not (?:a )?(?:required|requirement|must)|inget krav|inte ett krav|even better|extra intressant)(?![\p{L}])/iu;
const REQUIRED_CUE =
  /(?<![\p{L}])(?:required|requirements?|you must|must[- ]haves?|is a must|are a must|mandatory|essential|we require|you(?:'|’)ll need|you need|you have|you(?:'|’)ve|you bring|proficien(?:t|cy)|(?:strong|solid|deep|proven|extensive|hands[- ]on|professional) (?:experience|knowledge|understanding|skills|background|expertise)|\d+\+? (?:years?|yrs)|expertise in|fluent in|you should (?:be|have|know)|comfortable (?:with|working|writing|in|using)|(?:deep|good|basic|working|practical) (?:understanding|knowledge)|(?:relevant |practical |hands[- ]on )?experience (?:working )?with|familiar(?:ity)? with|krav(?:et)?\b|kräver|krävs|du (?:har|måste|behöver|ska|kan|besitter|är (?:van|trygg|duktig|skicklig|kunnig))|(?:mycket )?god(?:a)? (?:kunskap(?:er)?|erfarenhet|förmåga|vana|förståelse)|(?:gedigen|flerårig|dokumenterad|bred|stark|djup|flera års|några års) (?:erfarenhet|kunskap(?:er)?|vana)|minst \d+ år|års (?:arbetslivs)?erfarenhet)(?![\p{L}])/iu;

/** A label that makes the whole sentence a wish: "Preferred: …", "Det är meriterande om …". */
const PREFERRED_LABEL =
  /^\W*(?:preferred\s*:|nice[- ]to[- ]haves?\b|bonus(?: points)?\s*[:-]|(?:det (?:är|ses som) )?(?:extra |också |även |särskilt |starkt |mycket )?(?:meriterande|ett (?:stort )?plus) (?:om|ifall|med)\b|vi ser (?:det )?som (?:en )?(?:stor )?(?:fördel|meriterande)\b|meriterande\s*:|it(?:['’]s| is| would be) (?:also )?(?:a )?(?:big |strong )?(?:plus|bonus) if)/iu;
/** "gärna AWS", "preferably Azure": the wish reaches only the item that follows. */
const NARROW_CUE = /(?<![\p{L}])(?:gärna|preferably|ideally|helst)(?![\p{L}])/iu;

/** "You don't need to know it", "Du behöver inte": neither asked for nor wished. */
const WAIVED =
  /(?<![\p{L}])(?:(?:do not|don['’]t) (?:need|have) to (?:have|know|be)|no (?:prior )?(?:experience|knowledge) (?:is )?(?:needed|required|necessary)|du behöver (?:inte|ingen)|(?:det )?krävs (?:inte|ingen)|behöver du inte)(?![\p{L}])/iu;

/** "Experience with A, B and C is a plus": one noun phrase, wished for as a whole. */
const NOUN_OPENER =
  /^\W*(?:\p{L}+\s+){0,2}(?:experience|knowledge|familiarity|understanding|exposure|erfarenhet|kunskap\p{L}*|vana|kännedom)(?![\p{L}])/iu;
const TRAILING_WISH =
  /(?<![\p{L}])(?:(?:is|are|would be|is considered) (?:a )?(?:\p{L}+ )?(?:plus|bonus|advantage|merit|preferred|beneficial|desirable)|(?:är|ses som) (?:ett |en )?(?:\p{L}+ )?(?:plus|meriterande|fördel))\W*$/iu;
const PREDICATE =
  /(?<![\p{L}])(?:required|is a must|are a must|mandatory|essential|krävs|but|men)(?![\p{L}])/iu;

export type LeadIn = "preferred" | "required" | "roster" | "plain";

/** "The team consists of:" lists colleagues, not skills. */
const ROSTER =
  /(?<![\p{L}])(?:(?:teamet|gruppen) består av|(?:the )?team (?:consists of|includes|is made up of))(?![\p{L}])/iu;

const WANTED =
  /(?<![\p{L}])(?:requirements?|krävs|experience (?:in|with|of)|erfarenhet (?:av|inom)|you (?:have|bring|need)|du (?:har|kan))(?![\p{L}])/iu;

/**
 * A line that introduces what follows: "It's a plus if you have:". Only its last sentence speaks
 * for the list. `listNext` allows a missing colon when a bullet follows.
 */
export function leadInOf(line: string, listNext: boolean): LeadIn | null {
  const text = line.trim();
  if (BULLET.test(text) || !(text.endsWith(":") || (listNext && !/[.!?]$/.test(text)))) return null;
  const last = text.split(/(?<=[.!?])\s+(?=\p{Lu})/u).at(-1)!;
  const colon = text.endsWith(":");
  if (ROSTER.test(last)) return "roster";
  if (PREFERRED_CUE.test(last)) return "preferred";
  if (REQUIRED_CUE.test(last) || WANTED.test(last)) return "required";
  return colon ? "plain" : null;
}

export const isBullet = (line: string): boolean => BULLET.test(line);

function cueOf(text: string): Requirement | null {
  if (PREFERRED_CUE.test(text)) return "preferred";
  return REQUIRED_CUE.test(text) ? "required" : null;
}

/** The sentence as it bears on the mention at `at`: asides about something else are left out. */
function scopeOf(sentence: string, at: number): string {
  let text = sentence;
  // "Linux (Debian or Ubuntu preferred)" prefers a distribution, not Linux.
  text = text.replace(/\([^()]*\)/g, (aside, offset: number) =>
    PREFERRED_CUE.test(aside) && (at < offset || at >= offset + aside.length)
      ? " ".repeat(aside.length)
      : aside,
  );
  const narrow = NARROW_CUE.exec(text);
  if (narrow) {
    const rest = text
      .slice(narrow.index)
      .search(/[,;]|\.(?=\s|$)|\s(?:samt|och även|as well as)\s/iu);
    const end = rest < 0 ? text.length : narrow.index + rest;
    if (at < narrow.index || at >= end) {
      text = text.slice(0, narrow.index) + text.slice(narrow.index + narrow[0].length);
    }
  }
  return text;
}

/**
 * Requirement of one mention. When a sentence carries both kinds of cue ("Java is required,
 * Kotlin is a plus") only the clause around the mention decides.
 */
export function requirementOf(sentence: string, at: number, section: Section): Requirement {
  if (PREFERRED_LABEL.test(sentence)) return "preferred";
  if (WAIVED.test(sentence)) return PREFERRED_CUE.test(sentence) ? "preferred" : "unknown";
  if (
    NOUN_OPENER.test(sentence) &&
    TRAILING_WISH.test(sentence) &&
    !sentence.includes(";") &&
    !PREDICATE.test(sentence)
  ) {
    return "preferred";
  }
  // A semicolon separates two demands.
  let from = 0;
  let to = sentence.length;
  for (const m of sentence.matchAll(/;/g)) {
    if (m.index < at) from = m.index + 1;
    else {
      to = m.index;
      break;
    }
  }
  at -= from;
  sentence = sentence.slice(from, to);
  const scoped = scopeOf(sentence, at);
  let cue = cueOf(scoped);
  if (cue === "preferred" && REQUIRED_CUE.test(scoped.replace(PREFERRED_CUE, ""))) {
    const breaks = /[,;]|\s(?:but|while|whereas|men|medan)\s/giu;
    let start = 0;
    let end = scoped.length;
    for (const m of scoped.matchAll(breaks)) {
      if (m.index < at) start = m.index + m[0].length;
      else {
        end = m.index;
        break;
      }
    }
    cue = cueOf(scoped.slice(start, end));
  }
  if (cue === "preferred") return "preferred";
  if (section === "preferred") return "preferred";
  if (cue === "required" || section === "required") return "required";
  return "unknown";
}
