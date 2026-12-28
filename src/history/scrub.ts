/**
 * Removes contact details before anything is written to the local cache: emails and phone
 * numbers with the shared scrubber, and names written near a contact cue. Only the names
 * are cut, not the sentence: the older files often have no line or sentence breaks, so
 * dropping sentences would empty whole ads and lose their skills.
 */
import { findContacts, redactContacts } from "../ingest/scrub";

const CONTACT_CUE =
  /kontakta|kontaktperson|kontaktuppgift|kontakt\s*:|rekryterare|rekryteringsansvarig|rekryteringskonsult|facklig|frågor|upplysningar|välkommen att (?:ringa|höra|maila|mejla)|\bcontact\b|\brecruiter\b|questions/giu;
const CONTACT_HEADING = /^\W*(?:kontakt|kontaktperson(?:er)?|contacts?|fackliga[\p{L} ]*)\W*$/iu;
const PERSON = /\p{Lu}[\p{Ll}é]+(?:[- ]\p{Lu}[\p{Ll}é]+)+/gu;
/** A short line that is only a name, possibly with a role after a comma or dash. */
const NAME_LINE = /^\W*\p{Lu}\p{Ll}+(?:[- ]\p{Lu}\p{Ll}+){1,3}(?:\s*[,\-–|:].{0,60})?\W*$/u;
/** Characters around a cue within which a capitalised full name is taken to be a person. */
const BEFORE_CUE = 80;
const AFTER_CUE = 160;

function cutNamesNearCues(line: string): string {
  const windows = [...line.matchAll(CONTACT_CUE)].map(
    (m) => [m.index - BEFORE_CUE, m.index + m[0].length + AFTER_CUE] as const,
  );
  if (windows.length === 0) return line;
  return line.replace(PERSON, (name: string, at: number) =>
    windows.some(([from, to]) => at + name.length > from && at < to) ? " " : name,
  );
}

export function scrubContacts(text: string): string {
  const out: string[] = [];
  let underHeading = 0;
  for (const line of text.split("\n")) {
    if (CONTACT_HEADING.test(line)) {
      underHeading = 6;
      continue;
    }
    if (underHeading > 0 && line.trim() !== "") {
      underHeading -= 1;
      if (NAME_LINE.test(line) || findContacts(line).length > 0) continue;
    }
    out.push(redactContacts(cutNamesNearCues(line)));
  }
  return out.join("\n");
}
