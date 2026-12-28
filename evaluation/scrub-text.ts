/**
 * What a labeller may see. Stricter than what the database needs: it keeps no sentence that
 * names a contact person, on top of removing addresses and numbers.
 */
import { scrubContacts } from "../src/history/scrub";
import { isContactSentence, redactContacts, removeSignOffs } from "../src/ingest/scrub";

const NAME = String.raw`\p{Lu}[\p{Ll}é]+(?:[ -]\p{Lu}[\p{Ll}é]+){1,3}`;
/** A line that is only a name, maybe followed by a role. */
const NAME_LINE = new RegExp(String.raw`^[^\p{L}]*${NAME}\s*(?:[,|–-].{0,60})?$`, "u");
/** "Business Manager: First Last". */
const ROLE_AND_NAME = new RegExp(
  String.raw`(?:[Mm]anager|[Cc]hef|[Rr]ecruiter|[Rr]ekryterare|[Kk]ontaktperson|[Aa]nsvarig|[Ll]ead)\s*:\s*${NAME}`,
  "u",
);
/** A heading or lead-in that announces who to contact. */
const CONTACT_LEAD = /(?:kontakt|contact|frågor|questions)[^.!?]{0,40}:\s*$/iu;

/** Drops names that stand on their own lines, where no sentence names them. */
function dropNameLines(text: string): string {
  let after = 0;
  return text
    .split("\n")
    .filter((line) => {
      if (CONTACT_LEAD.test(line)) {
        after = 4;
        return true;
      }
      if (ROLE_AND_NAME.test(line)) return false;
      if (after === 0 || line.trim() === "") return true;
      after -= 1;
      return !NAME_LINE.test(line);
    })
    .join("\n");
}

export function scrubForLabelling(text: string): string {
  // Sign-offs and listed names span lines, so they go first, on the whole text.
  return scrubContacts(dropNameLines(removeSignOffs(text)))
    .split("\n")
    .map((line) =>
      redactContacts(
        line
          .split(/(?<=[.!?])\s+/u)
          .filter((sentence) => !isContactSentence(sentence))
          .join(" "),
      ),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
