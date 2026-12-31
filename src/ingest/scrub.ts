/**
 * Removes contact details before anything reaches the database. Pure and dependency free: the
 * extractor uses it for snippets, the adapters for titles.
 */

const AT = String.raw`(?:@|\s?[([{<]\s*(?:at|a|snabel-?a)\s*[)\]}>]\s?|\s+snabel-?a\s+)`;
const DOT = String.raw`(?:\.|\s?[([{<]\s*(?:dot|punkt)\s*[)\]}>]\s?|\s+(?:dot|punkt)\s+)`;
const EMAIL = new RegExp(
  String.raw`[\p{L}\p{N}._%+-]+${AT}[\p{L}\p{N}-]+(?:${DOT}[\p{L}\p{N}-]+)*${DOT}\p{L}{2,}`,
  "giu",
);
/** "name at domain dot se", spelled out without brackets. */
const SPELLED_EMAIL = /[\p{L}\p{N}._-]+\s+at\s+[\p{L}\p{N}-]+\s+(?:dot|punkt)\s+\p{L}{2,}/giu;
/** "name (at) domain" even without a top-level domain. */
const BRACKET_AT = /[\p{L}\p{N}._-]+\s?[([{]\s*(?:at|snabel-?a)\s*[)\]}]\s?[\p{L}\p{N}.-]+/giu;

/** Starts with +, 00 or a trunk 0; separators as people write them; 7 to 15 digits. */
const PHONE =
  /(?<![\p{L}\p{N}_/=#-])(?:\+\s?[1-9]|\(\+\s?[1-9]|00\s?[1-9]|\(?0[1-9])(?:[\s\u00a0().\/–-]{0,3}\d){4,14}(?![\p{L}\p{N}_])/gu;
/** North American forms without a leading + or 0. */
const PHONE_US = /(?<![\p{L}\p{N}_-])(?:\(\d{3}\)\s?|\d{3}[.-])\d{3}[.-]\d{4}(?![\p{L}\p{N}_-])/gu;
/**
 * National forms without + or a leading 0: Indian mobiles, Chinese mobiles, Australian 1300 and
 * 1800 numbers, North American numbers after a 1, Brazilian area codes. Each asks for the exact
 * grouping, so that salaries, versions and years stay.
 */
const PHONE_NATIONAL = new RegExp(
  String.raw`(?<![\p{L}\p{N}_/=#$€£¥₹.,-])(?:` +
    [
      String.raw`[6-9]\d{4}[ -]\d{5}(?<![05]000 \d{5}|000-\d{5})`,
      String.raw`[6-9]\d{9}`,
      String.raw`1[3-9]\d[ -]?\d{4}[ -]\d{4}`,
      String.raw`1[38]00[ -]\d{3}[ -]\d{3}`,
      String.raw`1[ .-](?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]\d{4}`,
      String.raw`\(\d{2}\)\s?\d{4,5}-\d{4}`,
    ].join("|") +
    String.raw`)(?![\p{L}\p{N}_%]|[.,-]\d)`,
  "gu",
);
/** Japanese and Chinese ads write digits and signs full width; each becomes one ASCII character. */
const narrow = (text: string) =>
  text.replace(/[０-９＋－（）]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
/** A number announced as a phone number, in any format. */
const PHONE_LABELLED =
  /(?<![\p{L}])(?:tel|telefon|telefonnummer|phone|mobil|mobile|ring|sms|whatsapp|call|fax|電話|電話番号|전화|联系电话)\s*(?:no|nr|number)?\s*[.:]?\s*\+?\d(?:[\s\u00a0().\/–-]{0,3}\d){4,14}/giu;

function digits(value: string): number {
  return value.replace(/\D/g, "").length;
}

const DATE_LIKE = /^\(?0?\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}$/;

export interface ContactMatch {
  kind: "email" | "phone";
  index: number;
  length: number;
}

/** Every email address or phone number in `text`. Used to scrub and to verify the database. */
export function findContacts(text: string): ContactMatch[] {
  const found: ContactMatch[] = [];
  const hasAt = /@|[([{<]\s*(?:at|a|snabel)|snabel|\s(?:dot|punkt)\s/i.test(text);
  if (hasAt) {
    for (const re of [EMAIL, SPELLED_EMAIL, BRACKET_AT]) {
      for (const m of text.matchAll(re)) {
        found.push({ kind: "email", index: m.index, length: m[0].length });
      }
    }
  }
  const plain = narrow(text);
  if (/\d/.test(plain)) {
    for (const re of [PHONE, PHONE_US, PHONE_NATIONAL, PHONE_LABELLED]) {
      for (const m of plain.matchAll(re)) {
        const count = digits(m[0]);
        if (count > 15 || DATE_LIKE.test(m[0].trim())) continue;
        if (re === PHONE && count < 7) continue;
        found.push({ kind: "phone", index: m.index, length: m[0].length });
      }
    }
  }
  return found;
}

const CONTACT_CUE =
  /(?<![\p{L}])(?:kontakta|kontaktperson(?:er)?|kontaktuppgifter|frågor|rekryterare|rekryteringsansvarig|ansvarig rekryterare|rekryterande chef|facklig\p{L}*|contact(?!\s*(?:cent|form|less))|reach out|get in touch|prata med|hör av dig till|mejla|maila|talk to|recruiter|hiring manager|talent (?:partner|acquisition)|questions?|enquiries|inquiries)(?![\p{L}])/iu;
/** Cue directly followed by a name: "kontakta Anna", "contact our recruiter Anna". */
const CUE_THEN_NAME =
  /(?<![\p{L}])(?:[Kk]ontakta|[Kk]ontaktperson(?:er)?|[Cc]ontact|[Rr]each out to|[Gg]et in touch with|[Pp]rata med|[Hh]ör av dig till|[Mm]ejla|[Mm]aila|[Tt]alk to|[Rr]ecruiter|[Rr]ekryterare|[Rr]ekryteringsansvarig|[Rr]ekryterande chef|[Hh]iring [Mm]anager)\s*(?:is|är|:|,|-|–)?\s*(?:(?:our|vår|the|me,?|mig,?)\s+(?:\p{Ll}+\s+){0,2})?(\p{Lu}\p{Ll}+)/u;
const FULL_NAME = /(?<=[\p{Ll},:]\s)(\p{Lu}\p{Ll}+)[ -](\p{Lu}\p{Ll}+)/u;
const NOT_A_NAME = new Set(
  (
    "Us Our The Team Me Oss Vår Mig Data Cloud Apache Amazon Microsoft Google Azure Web Spring Visual Power Active " +
    "Machine Software Senior Junior Lead Staff Engineer Developer Center Centre Please Vid Om Sweden Stockholm " +
    "Göteborg Malmö Europe Spain Dubai Talent Human Resources People Recruitment Relations"
  ).split(" "),
);

/** True for a sentence that carries contact details or names a contact person. */
export function isContactSentence(sentence: string): boolean {
  if (findContacts(sentence).length > 0) return true;
  if (!CONTACT_CUE.test(sentence)) return false;
  const direct = CUE_THEN_NAME.exec(sentence);
  if (direct && !NOT_A_NAME.has(direct[1]!)) return true;
  const full = FULL_NAME.exec(sentence);
  return full !== null && !NOT_A_NAME.has(full[1]!) && !NOT_A_NAME.has(full[2]!);
}

const SIGN_OFF =
  /^[ \t]*(?:##[ \t]*)?(?:(?:med[ \t]+)?(?:vänlig(?:a)?|varma|bästa)[ \t]+hälsning(?:ar)?|hälsningar|mvh|(?:(?:best|kind|warm)(?:est)?[ \t]+)?regards|sincerely|best wishes|un saludo|atentamente)(?![\p{L}])[ \t]*[,!:.]?/imu;
/** "Anna", "Anna von Testsson, Recruiter": one to four capitalised words and an optional role. */
const NAME_LINE =
  /^[ \t]*(?:\/{0,2}[ \t]*)?\p{Lu}[\p{L}'’.-]*(?:[ \t]+(?:(?:von|van|de|af|del)[ \t]+)?\p{Lu}[\p{L}'’.-]*){0,3}(?:[ \t]*[,|/–-].{0,80})?[ \t]*$/u;

/** A line or heading that announces who to contact; the names follow on their own lines. */
const CONTACT_LEAD =
  /(?:(?<![\p{L}])(?:kontakta|kontaktperson(?:er)?|kontaktuppgifter|kontakt|contacts?|contact person)[ \t]*:|^[ \t]*##[ \t]*(?:kontakt|kontaktperson(?:er)?|contacts?)[ \t]*:?)[ \t]*$/iu;
/** Two to four capitalised words and an optional role: enough to be a person, not a heading word. */
const PERSON_LINE =
  /^[ \t]*(?:[-•*][ \t]*)?(\p{Lu}[\p{Ll}é'’.-]+(?:[ \t]+(?:(?:von|van|de|af|del)[ \t]+)?\p{Lu}[\p{Ll}é'’.-]+){1,3})(?:[ \t]*[,|/–-].{0,80})?[ \t]*$/u;
/** "Business Manager: First Last": the name after a role that is someone to get in touch with. */
const ROLE_THEN_NAME =
  /((?<![\p{L}])(?:[Bb]usiness [Mm]anager|[Hh]iring [Mm]anager|[Rr]ecruiting [Mm]anager|[Rr]ecruiter|[Rr]ekryterare|[Rr]ekryteringsansvarig|[Rr]ekryterande chef|[Kk]onsultchef|[Ee]nhetschef|[Gg]ruppchef|[Aa]vdelningschef|[Kk]ontaktperson|[Cc]ontact [Pp]erson)[ \t]*:[ \t]*)(\p{Lu}[\p{Ll}é'’-]+(?:[ \t]+\p{Lu}[\p{Ll}é'’-]+){1,3})(?=[ \t]*(?:$|[,.;|/(–-]))/gmu;

const isName = (words: string) => !words.split(/[ \t]+/).some((word) => NOT_A_NAME.has(word));

/** Removes contact persons that no sentence names: listed under a lead-in, or after their role. */
export function removeListedNames(text: string): string {
  let names = 0;
  const lines = text.split("\n").filter((line) => {
    if (CONTACT_LEAD.test(line)) {
      names = 3;
      return true;
    }
    if (names === 0 || !line.trim()) return true;
    const person = PERSON_LINE.exec(line);
    if (person && isName(person[1]!)) {
      names--;
      return false;
    }
    names = 0;
    return true;
  });
  return lines
    .join("\n")
    .replace(ROLE_THEN_NAME, (match, role: string, name: string) => (isName(name) ? role : match));
}

/**
 * Drops the names signed under a closing greeting, and the listed contact names; the greeting and
 * the rest stay.
 */
export function removeSignOffs(text: string): string {
  return removeListedNames(removeSigned(text));
}

function removeSigned(text: string): string {
  if (!SIGN_OFF.test(text)) return text;
  const out: string[] = [];
  let names = 0;
  for (const line of text.split("\n")) {
    const greeting = SIGN_OFF.exec(line);
    if (greeting) {
      const rest = line.slice(greeting[0].length);
      // A greeting that goes on as a sentence is not a signature.
      const signed = !rest.trim() || NAME_LINE.test(rest);
      names = signed ? 3 : 0;
      out.push(signed ? greeting[0] : line);
    } else if (names > 0 && !line.trim()) {
      out.push(line);
    } else if (names > 0 && NAME_LINE.test(line)) {
      names--;
    } else {
      names = 0;
      out.push(line);
    }
  }
  return out.join("\n");
}

export function redactContacts(input: string): string {
  const text = removeSignOffs(input);
  const found = findContacts(text).sort((a, b) => a.index - b.index);
  if (found.length === 0) return text;
  let out = "";
  let at = 0;
  for (const { index, length } of found) {
    if (index >= at) out += text.slice(at, index);
    at = Math.max(at, index + length);
  }
  return (out + text.slice(at)).replace(/[ \t]{2,}/g, " ").trim();
}

/** Titles keep their wording minus contact details and "contact X" tails. */
export function scrubTitle(title: string): string {
  const parts = title.split(/(\s+[-–|•]\s+|\s*\|\s*|(?<=[.!?])\s+)/u);
  let out = "";
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i]!;
    if (isContactSentence(part) && findContacts(part).length === 0) continue;
    out += (out ? (parts[i - 1] ?? " ") : "") + redactContacts(part);
  }
  return out
    .replace(/\s+/g, " ")
    .replace(/[\s,:;(–|-]+$/u, "")
    .trim();
}
