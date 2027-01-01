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

export const userSchema = z.object({ submitted: z.array(z.number().int()) });

/** `item/{id}.json`, a story or a comment. An id that holds nothing reads as `null`. */
export const itemSchema = z
  .object({
    id: z.number().int(),
    by: z.string().optional(),
    parent: z.number().int().optional(),
    time: z.number().int().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    kids: z.array(z.number().int()).optional(),
    dead: z.boolean().optional(),
    deleted: z.boolean().optional(),
  })
  .nullable();

/** What is kept of an item, in memory and in the cache. Never the author. */
export type Item = Omit<NonNullable<z.infer<typeof itemSchema>>, "by">;

/**
 * Drops the author, and all but the mark of a deleted or dead item. An item with no author is a
 * deleted one.
 */
export function trimItem(item: NonNullable<z.infer<typeof itemSchema>>): Item {
  const { id, by, parent, time, title, text, kids, dead, deleted } = item;
  if (deleted || !by) return { id, time, deleted: true };
  if (dead) return { id, time, dead: true };
  // Of a story only the title and the comment ids are used.
  return title === undefined ? { id, parent, time, text } : { id, time, title, kids };
}

export interface Thread {
  id: number;
  /** The month the thread is for, `YYYY-MM`, from its title. */
  month: string;
}

/** The thread an item is, if it is a monthly hiring thread since January 2016. */
export function threadOf({ id, title }: Item): Thread | null {
  const found = TITLE.exec(title ?? "");
  const number = found ? MONTHS.indexOf(found[1]!) + 1 : 0;
  if (!found || !number) return null;
  const month = `${found[2]}-${String(number).padStart(2, "0")}`;
  return month < FIRST_MONTH ? null : { id, month };
}

export interface Post {
  id: number;
  /** The post's first line: what the extractor is given as the title. */
  title: string;
  /** The lines after it. */
  text: string;
}

/** A top-level comment as a post; null for a deleted, dead, flagged or empty one. */
export function toPost(comment: Item): Post | null {
  if (comment.deleted || comment.dead || !comment.text) return null;
  const [title, ...rest] = htmlToText(comment.text).split("\n");
  if (!title || /^\[(?:deleted|dead|flagged)\]$/i.test(title)) return null;
  // The bullet and heading marks that htmlToText writes are no part of a title.
  return { id: comment.id, title: title.replace(/^(?:## |- )/, ""), text: rest.join("\n") };
}

/** One post = one ad: every top-level comment of the thread that `toPost` keeps. */
export function postsOf(thread: number, comments: readonly (Item | null)[]): Post[] {
  return comments.flatMap((c) => (c && c.parent === thread ? (toPost(c) ?? []) : []));
}
