/**
 * Reads the threads and their comments from hn.algolia.com. The flat comment search stops at
 * 1000 hits and large threads hold more, so each thread is read as one item tree. Text stays in
 * memory. HN_CACHE=<dir> keeps the replies on disk, for development only (under evidence/).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFetchJson, mapLimit, type FetchJson } from "../ingest/http";
import { hiringThreads, itemSchema, postsOf, storiesSchema, type Post, type Thread } from "./posts";

const API = "https://hn.algolia.com/api/v1";
const PARALLEL = 2;
const SINCE = Date.UTC(2015, 11, 1) / 1000;

export type ThreadPosts = Thread & { posts: Post[] };

export interface DownloadOptions {
  fetchJson?: FetchJson;
  cache?: string | undefined;
  log?: (line: string) => void;
}

export async function downloadThreads(options: DownloadOptions = {}): Promise<ThreadPosts[]> {
  const { cache = process.env.HN_CACHE, log = () => {} } = options;
  const fetchJson = options.fetchJson ?? createFetchJson();
  const read = async (name: string, url: string) => {
    const file = cache ? join(cache, `${name}.json`) : null;
    if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as unknown;
    const reply = await fetchJson(url);
    if (file) {
      mkdirSync(cache!, { recursive: true });
      writeFileSync(file, JSON.stringify(reply));
    }
    return reply;
  };

  const stories = storiesSchema.parse(
    await read(
      "stories",
      `${API}/search_by_date?tags=story,author_whoishiring&hitsPerPage=1000` +
        `&numericFilters=created_at_i%3E${SINCE}`,
    ),
  );
  if (stories.nbHits > stories.hits.length) throw new Error("the list of threads is cut off");
  const threads = hiringThreads(stories);
  log(`${threads.length} threads, ${threads[0]?.month} to ${threads.at(-1)?.month}`);
  return mapLimit(threads, PARALLEL, async (thread) => {
    const item = itemSchema.parse(await read(`item-${thread.id}`, `${API}/items/${thread.id}`));
    const posts = postsOf(item);
    log(`${thread.month}: ${posts.length} posts`);
    return { ...thread, posts };
  });
}
