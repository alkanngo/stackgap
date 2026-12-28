/** Sends exactly what was typed to the API and reports what came back, errors included. */

export interface Reply {
  status: number;
  /** Seconds, from a 429's Retry-After. */
  retryAfter: number | null;
  body: string;
}

export function formatBody(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    // Not JSON (a proxy's error page, say): show it as it is.
    return text;
  }
}

export async function runQuery(query: string, url = "/api/graphql"): Promise<Reply> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query }),
  });
  const body = formatBody(await response.text());
  const wait = Number(response.headers.get("retry-after"));
  return { status: response.status, retryAfter: wait > 0 ? wait : null, body };
}

export function describeReply({ status, retryAfter }: Reply): string {
  if (status === 429) {
    return `HTTP 429: too many requests.${retryAfter ? ` Try again in ${retryAfter} seconds.` : ""}`;
  }
  return `HTTP ${status}`;
}
