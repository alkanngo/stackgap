import type { Requirement } from "../../contract";
import { SELF_HEADING } from "./noise";

/** Headings and inline cues that say whether a mention is required or merely preferred. */

const PREFERRED_HEADING =
  /meriterande|^(?:meriter|extra (?:plus|meriter)|plus(?:poäng)?\b|bonus|nice[- ]to[- ]haves?|good to have|preferred|desirable|(?:it(?:'|’)?s |it is )?(?:a )?(?:plus|bonus) if|even better if|extra credit|det är (?:ett )?plus)/i;
const REQUIRED_HEADING =
  /^(?:krav\b|kraven|skallkrav|ska-krav|kravprofil|kvalifikation|kompetenskrav|kompetenser?\b|din (?:bakgrund|profil|kompetens|erfarenhet)|vem är du|vi söker\b|vi (?:tror|ser) att du|du som söker|du (?:har|ska ha|bör ha|behöver)|om dig|profil(?:en)?\b|för att lyckas|vi förväntar|requirements?|(?:minimum|basic|required|key) (?:qualifications|requirements|skills|experience)|qualifications?|must[- ]haves?|what you(?:(?:'|’)ll| will)? (?:need|bring|have)|what you(?:(?:'|’)?re)? bringing|what we(?:(?:'|’)re| are)? looking for|what we(?:(?:'|’)d)? (?:need|like to see)|who you are|who we(?:(?:'|’)re| are) looking for|about you|you (?:have|bring|are|might be|may be)|your (?:profile|background|experience|skills|qualifications)|skills\b|experience\b|we(?:(?:'|’)d| would) love to hear from you|to be successful|you should apply|ideal candidate)/i;
const OTHER_HEADING =
  /^(?:om (?:oss|rollen|tjänsten|företaget|arbetsplatsen|uppdraget|jobbet|teamet)|arbetsuppgifter|dina arbetsuppgifter|(?:det )?vi erbjuder|vad vi erbjuder|villkor|ansökan|övrigt|så ansöker|rollen|tjänsten|uppdraget|about (?:us|the|our)|company|responsibilities|(?:key|your) responsibilities|what you(?:(?:'|’)ll| will) (?:do|be|work)|in this role|benefits|perks|what we offer|we offer|how to apply|the role|your role|compensation|salary|location|why )/i;

/** `self`: the employer talking about itself or its benefits. */
export type Section = "required" | "preferred" | "other" | "self";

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
  if (!text || text.split(/\s+/).length > 11) return null;
  if (PREFERRED_HEADING.test(text)) return "preferred";
  if (SELF_HEADING.test(text)) return "self";
  if (REQUIRED_HEADING.test(text)) return "required";
  if (OTHER_HEADING.test(text)) return "other";
  return marked || /:$/.test(line.trim()) ? "other" : null;
}

const PREFERRED_CUE =
  /(?<![\p{L}])(?:meriterande|meriterar|merit\b|ett (?:stort )?plus|stort plus|plus(?:poäng)?(?=\s*(?:[.!,)]|$|om\b|if\b|:))|a (?:big |strong |huge |definite )?plus|is a bonus|are a bonus|a bonus\b|bonus points|bonus if|bonus:|nice[- ]to[- ]haves?|good to have|preferred|preferably|advantage(?:ous)?|beneficial|desirable|an asset|gärna|(?:en |stor )fördel|not (?:a )?(?:required|requirement|must)|inget krav|inte ett krav|even better)(?![\p{L}])/iu;
const REQUIRED_CUE =
  /(?<![\p{L}])(?:required|requirements?|you must|must[- ]haves?|is a must|are a must|mandatory|essential|we require|you(?:'|’)ll need|you need|you have|you(?:'|’)ve|you bring|proficien(?:t|cy)|(?:strong|solid|deep|proven|extensive|hands[- ]on|professional) (?:experience|knowledge|understanding|skills|background|expertise)|\d+\+? (?:years?|yrs)|expertise in|fluent in|krav(?:et)?\b|kräver|krävs|du (?:har|måste|behöver|ska|kan|besitter|är (?:van|trygg|duktig|skicklig|kunnig))|(?:mycket )?god(?:a)? (?:kunskap(?:er)?|erfarenhet|förmåga|vana)|(?:gedigen|flerårig|dokumenterad|bred|stark|djup|flera års|några års) (?:erfarenhet|kunskap(?:er)?|vana)|minst \d+ år|års (?:arbetslivs)?erfarenhet)(?![\p{L}])/iu;

function cueOf(text: string): Requirement | null {
  if (PREFERRED_CUE.test(text)) return "preferred";
  return REQUIRED_CUE.test(text) ? "required" : null;
}

/**
 * Requirement of one mention. When a sentence carries both kinds of cue ("Java is required,
 * Kotlin is a plus") only the clause around the mention decides.
 */
export function requirementOf(sentence: string, at: number, section: Section): Requirement {
  let cue = cueOf(sentence);
  if (cue === "preferred" && REQUIRED_CUE.test(sentence.replace(PREFERRED_CUE, ""))) {
    const breaks = /[,;]|\s(?:but|while|whereas|men|medan)\s/giu;
    let start = 0;
    let end = sentence.length;
    for (const m of sentence.matchAll(breaks)) {
      if (m.index < at) start = m.index + m[0].length;
      else {
        end = m.index;
        break;
      }
    }
    cue = cueOf(sentence.slice(start, end));
  }
  if (cue === "preferred") return "preferred";
  if (section === "preferred") return "preferred";
  if (cue === "required" || section === "required") return "required";
  return "unknown";
}
