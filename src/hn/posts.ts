/** What a "Who is hiring?" thread is, and which of its comments are posts. Pure. */
import { z } from "zod";
import { htmlToText } from "../ingest/html";

/** The monthly thread. Not "Who wants to be hired?", "Freelancer?" or the one-off "right now". */
const TITLE = /^Ask HN: Who is hiring\? \(([A-Z][a-z]+) (\d{4})\)$/;
const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
export const FIRST_MONTH = "2016-01";

export const storiesSchema = z.object({
  nbHits: z.number().int(),
  hits: z.array(z.object({ objectID: z.string(), title: z.string().nullable() })),
});

export interface Thread {
  id: number;
  /** The month the thread is for, `YYYY-MM`, from its title. */
  month: string;
}

/** The threads since January 2016, oldest first. */
export function hiringThreads(stories: z.infer<typeof storiesSchema>): Thread[] {
  return stories.hits
    .flatMap(({ objectID, title }) => {
      const found = TITLE.exec(title ?? "");
      const number = found ? MONTHS.indexOf(found[1]!) + 1 : 0;
      if (!found || !number) return [];
      const month = `${found[2]}-${String(number).padStart(2, "0")}`;
      return month < FIRST_MONTH ? [] : [{ id: Number(objectID), month }];
    })
    .sort((a, b) => a.month.localeCompare(b.month) || a.id - b.id);
}

/** `items/{id}`: the thread with its comments as a tree. Only the first level is read. */
export const itemSchema = z.object({
  id: z.number().int(),
  children: z.array(
    z.object({
      id: z.number().int(),
      parent_id: z.number().int().nullable(),
      author: z.string().nullable(),
      text: z.string().nullable(),
    }),
  ),
});

export interface Post {
  id: number;
  /** The post's first line: what the extractor is given as the title. */
  title: string;
  /** The lines after it. */
  text: string;
}

/** A top-level comment as a post; null for a deleted or empty one. */
export function toPost(comment: z.infer<typeof itemSchema>["children"][number]): Post | null {
  if (!comment.author || !comment.text) return null;
  const [title, ...rest] = htmlToText(comment.text).split("\n");
  if (!title || /^\[(?:deleted|dead|flagged)\]$/i.test(title)) return null;
  // The bullet and heading marks that htmlToText writes are no part of a title.
  return { id: comment.id, title: title.replace(/^(?:## |- )/, ""), text: rest.join("\n") };
}

/** One post = one ad: every top-level comment of the thread that is neither deleted nor empty. */
export function postsOf(item: z.infer<typeof itemSchema>): Post[] {
  return item.children.filter((c) => c.parent_id === item.id).flatMap((c) => toPost(c) ?? []);
}
