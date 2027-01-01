/** JSON over HTTPS with timeouts, retries with backoff and jitter, and a polite User-Agent. */

import { REPOSITORY_URL } from "../lib/repository";

/** Every request of the ingest says who it is and where to ask. */
export const USER_AGENT = `stackgap-ingest (+${REPOSITORY_URL})`;

export type FetchJson = (url: string) => Promise<unknown>;

export interface HttpOptions {
  fetch?: typeof fetch;
  attempts?: number;
  timeoutMs?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const MAX_DELAY_MS = 60_000;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`HTTP ${status} for ${new URL(url).host}${new URL(url).pathname}`);
    this.name = "HttpError";
  }
}

const retryable = (status: number) => status === 408 || status === 429 || status >= 500;

export function createFetchJson(options: HttpOptions = {}): FetchJson {
  const {
    fetch: request = fetch,
    attempts = 5,
    timeoutMs = 60_000,
    baseDelayMs = 1_000,
    sleep = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    random = Math.random,
  } = options;

  return async (url) => {
    for (let attempt = 1; ; attempt++) {
      let wait = 0;
      try {
        const response = await request(url, {
          headers: { accept: "application/json", "user-agent": USER_AGENT },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) return await response.json();
        if (!retryable(response.status)) throw new HttpError(response.status, url);
        wait = Number(response.headers.get("retry-after")) * 1000 || 0;
        throw new HttpError(response.status, url);
      } catch (error) {
        const final = error instanceof HttpError && !retryable(error.status);
        if (final || attempt >= attempts) throw error;
        // Full jitter on an exponential ceiling, never shorter than the server asked for.
        const backoff = random() * baseDelayMs * 2 ** (attempt - 1);
        await sleep(Math.min(MAX_DELAY_MS, Math.max(wait, backoff)));
      }
    }
  };
}

export type OpenStream = (url: string) => Promise<AsyncIterable<Uint8Array>>;

/** JobStream allows one stream request a minute. */
const RATE_LIMIT_MS = 60_000;

export interface StreamOptions extends Pick<HttpOptions, "fetch" | "attempts" | "sleep"> {
  /** The longest pause in a body. A large download may take many minutes in all. */
  idleMs?: number;
}

/**
 * A large JSON body, handed over chunk by chunk. A refused request is tried again; a body that
 * breaks off is the reader's to notice.
 */
export function createOpenStream(options: StreamOptions = {}): OpenStream {
  const {
    fetch: request = fetch,
    attempts = 5,
    idleMs = 120_000,
    sleep = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  } = options;

  return async (url) => {
    for (let attempt = 1; ; attempt++) {
      const abort = new AbortController();
      let idle = setTimeout(() => abort.abort(), idleMs);
      try {
        const response = await request(url, {
          headers: { accept: "application/json", "user-agent": USER_AGENT },
          signal: abort.signal,
        });
        if (!response.ok || !response.body) throw new HttpError(response.status, url);
        const body = response.body;
        return (async function* () {
          try {
            for await (const chunk of body) {
              clearTimeout(idle);
              idle = setTimeout(() => abort.abort(), idleMs);
              yield chunk;
            }
          } finally {
            clearTimeout(idle);
          }
        })();
      } catch (error) {
        clearTimeout(idle);
        const status = error instanceof HttpError ? error.status : null;
        if ((status !== null && !retryable(status)) || attempt >= attempts) throw error;
        await sleep(status === 429 ? RATE_LIMIT_MS : 1_000 * 2 ** (attempt - 1));
      }
    }
  };
}

/** Runs `task` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
