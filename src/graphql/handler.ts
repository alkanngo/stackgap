import { parse, type ParseOptions, type Source } from "graphql";
import { createYoga, type Plugin } from "graphql-yoga";
import { consumeRequest } from "@/server/rate-limit";
import { createContext, type Context, type ResponseState } from "./context";
import { limitsRule, MAX_BODY_BYTES, MAX_TOKENS } from "./limits";
import { schema } from "./schema";

const limits: Plugin = {
  onParse({ setParseFn }) {
    setParseFn((source: string | Source, options?: ParseOptions) =>
      parse(source, { ...options, maxTokens: MAX_TOKENS }),
    );
  },
  onValidate({ addValidationRule }) {
    addValidationRule(limitsRule);
  },
};

const yoga = createYoga<{ state: ResponseState }, Context>({
  schema,
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
  context: ({ request, state }) => createContext(request, state),
  plugins: [limits],
  // A public read API: any origin may read, without credentials.
  cors: { origin: "*", credentials: false, methods: ["GET", "POST", "OPTIONS"] },
  multipart: false,
  batching: false,
  // Problems only: no line per request.
  logging: "warn",
});

function failure(status: number, code: string, message: string, retryAfter?: number) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  };
  if (retryAfter !== undefined) {
    headers["Retry-After"] = String(retryAfter);
    headers["Access-Control-Expose-Headers"] = "Retry-After";
  }
  const extensions = retryAfter === undefined ? { code } : { code, retryAfter };
  return Response.json({ errors: [{ message, extensions }] }, { status, headers });
}

/** The request with its body read, or null when the body is over the size limit. */
async function bounded(request: Request): Promise<Request | null> {
  if (request.method !== "POST" || !request.body) return request;
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: Buffer.concat(chunks),
  });
}

export async function handleGraphQL(incoming: Request): Promise<Response> {
  if (incoming.method !== "OPTIONS") {
    let rate;
    try {
      rate = await consumeRequest(incoming);
    } catch (error) {
      console.error("graphql: rate limit unavailable", error instanceof Error ? error.name : "");
      return failure(503, "UNAVAILABLE", "The service is unavailable.");
    }
    if (!rate.allowed) {
      return failure(429, "RATE_LIMITED", "Too many requests.", rate.retryAfter);
    }
  }
  const request = await bounded(incoming);
  if (!request) return failure(413, "BAD_USER_INPUT", "The request body is too large.");

  const state: ResponseState = { setCookie: null };
  const response = await yoga.handleRequest(request, { state });
  if (!state.setCookie) return response;
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", state.setCookie);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Runs a query for the server's own page rendering: the same schema, limits and reply as over
 * HTTP, without a request from anyone, so nothing is counted against a rate limit.
 */
export async function replyTo(query: string): Promise<Response> {
  const request = new Request("http://localhost/api/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ query }),
  });
  return yoga.handleRequest(request, { state: { setCookie: null } });
}
