/**
 * Reads the threads and their comments from the official Hacker News API
 * (https://github.com/HackerNews/API): the `submitted` list of `whoishiring`, then each thread
 * item, then each of its top-level comments (`kids`). At most four requests at a time.
 * Text stays in memory. HN_CACHE=<dir> (under evidence/) keeps the items on disk, without the
 * author, so that a second run does not ask for them again.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFetchJson, mapLimit, type FetchJson } from "../ingest/http";
import {
  FIRST_MONTH,
  itemSchema,
  postsOf,
  threadOf,
  trimItem,
  userSchema,
  type Item,
  type Post,
  type Thread,
} from "./posts";
import { quarterOfMonth } from "./quarters";

const API = "https://hacker-news.firebaseio.com/v0";
export const PARALLEL = 4;

export type ThreadPosts = Thread & { posts: Post[] };

export interface DownloadOptions {
  fetchJson?: FetchJson;
  cache?: string | undefined;
  log?: (line: string) => void;
  /** Quarters that are not read again: their threads and comments are not asked for. */
  have?: ReadonlySet<string>;
  /** The day of the run, `YYYY-MM-DD`. */
  today?: string;
}

/** The quarters from the first thread's to the one of `month`. */
function quartersUpTo(month: string): string[] {
  const quarters: string[] = [];
  const last = quarterOfMonth(month);
  for (let year = Number(FIRST_MONTH.slice(0, 4)); ; year++) {
    for (const n of [1, 2, 3, 4]) {
      const quarter = `${year}-Q${n}`;
      if (quarter > last) return quarters;
      quarters.push(quarter);
    }
  }
}

export async function downloadThreads(options: DownloadOptions = {}): Promise<ThreadPosts[]> {
  const {
    cache = process.env.HN_CACHE,
    log = () => {},
    have = new Set<string>(),
    today = new Date().toISOString().slice(0, 10),
  } = options;
  const fetchJson = options.fetchJson ?? createFetchJson();
  const thisMonth = today.slice(0, 7);
  const current = quarterOfMonth(thisMonth);
  const known = new Map<number, Item | null>();
  let requests = 0;
  let cached = 0;

  const read = async (id: number): Promise<Item | null> => {
    const seen = known.get(id);
    if (seen !== undefined) return seen;
    const file = cache ? join(cache, `item-${id}.json`) : null;
    let item: Item | null;
    if (file && existsSync(file)) {
      cached += 1;
      item = JSON.parse(readFileSync(file, "utf8")) as Item | null;
    } else {
      requests += 1;
      const reply = itemSchema.parse(await fetchJson(`${API}/item/${id}.json`));
      item = reply && trimItem(reply);
      // A thread that can still get comments is asked for again next time.
      const thread = item && threadOf(item);
      if (file && !(thread && quarterOfMonth(thread.month) >= current)) {
        mkdirSync(cache!, { recursive: true });
        writeFileSync(file, JSON.stringify(item));
      }
    }
    known.set(id, item);
    return item;
  };

  requests += 1;
  const { submitted } = userSchema.parse(await fetchJson(`${API}/user/whoishiring.json`));
  const newestFirst = [...new Set(submitted)].sort((a, b) => b - a);
  const wanted = quartersUpTo(thisMonth).filter((q) => !have.has(q));
  const found: { thread: Thread; kids: number[] }[] = [];
  const take = (item: Item | null) => {
    const thread = item && !item.dead && !item.deleted ? threadOf(item) : null;
    if (thread && !have.has(quarterOfMonth(thread.month))) {
      found.push({ thread, kids: item!.kids ?? [] });
    }
  };

  if (!have.size) {
    (await mapLimit(newestFirst, PARALLEL, read)).forEach(take);
  } else if (wanted.length) {
    // Newest first, one at a time, until every month wanted has its thread or an item is older
    // than the first quarter wanted. Ids grow with time, so nothing further down is needed.
    const oldest = wanted[0]!;
    const months = new Set<string>();
    for (let m = (Number(oldest.slice(6)) - 1) * 3 + 1, y = Number(oldest.slice(0, 4)); ;) {
      const month = `${y}-${String(m).padStart(2, "0")}`;
      if (month > thisMonth) break;
      if (!have.has(quarterOfMonth(month))) months.add(month);
      [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
    }
    for (const id of newestFirst) {
      if (!months.size) break;
      const item = await read(id);
      if (item?.time && quarterOfMonth(new Date(item.time * 1000).toISOString()) < oldest) break;
      take(item);
      for (const { thread } of found) months.delete(thread.month);
    }
  }

  found.sort((a, b) => a.thread.month.localeCompare(b.thread.month) || a.thread.id - b.thread.id);
  log(
    `${found.length} threads to read` +
      (found.length ? `, ${found[0]!.thread.month} to ${found.at(-1)!.thread.month}` : ""),
  );
  const kids = found.flatMap(({ kids }) => kids);
  let done = 0;
  const comments = await mapLimit(kids, PARALLEL, async (id) => {
    const item = await read(id);
    if (++done % 5000 === 0) log(`${done} of ${kids.length} comments`);
    return item;
  });

  let next = 0;
  const skipped = { null: 0, deleted: 0, dead: 0, empty: 0 };
  const threads = found.map(({ thread, kids }) => {
    const items = comments.slice(next, (next += kids.length));
    const posts = postsOf(thread.id, items);
    const gone = items.filter((i) => i === null).length;
    const deleted = items.filter((i) => i?.deleted).length;
    const dead = items.filter((i) => i?.dead && !i.deleted).length;
    skipped.null += gone;
    skipped.deleted += deleted;
    skipped.dead += dead;
    skipped.empty += items.length - gone - deleted - dead - posts.length;
    log(`${thread.month}: ${posts.length} posts of ${kids.length} comments`);
    return { ...thread, posts };
  });
  log(
    `skipped: ${skipped.deleted} deleted, ${skipped.dead} dead, ${skipped.empty} empty or ` +
      `flagged, ${skipped.null} null. ${requests} requests, ${cached} items from the cache.`,
  );
  return threads;
}
