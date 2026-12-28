/**
 * What a labeller may see. Stricter than what the database needs: it keeps no sentence that
 * names a contact person, on top of removing addresses and numbers.
 */
import { scrubContacts } from "../src/history/scrub";
import { isContactSentence, redactContacts } from "../src/ingest/scrub";

export function scrubForLabelling(text: string): string {
  return scrubContacts(text)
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
