import type { FoundSkill } from "../cv/types";
import { extract } from "./index";

/** The skills a CV names, in the order they stand in it. */
export function extractCv(text: string): FoundSkill[] {
  return extract({ title: "", text }).map(({ slug, snippet }) => ({
    slug,
    line: snippet,
    at: [0, 0],
  }));
}
