/**
 * The fetch client for TanStack Query. Documents are typed by codegen:
 *
 *   useQuery({ queryKey: ["jobs", vars], queryFn: ({ signal }) =>
 *     gqlFetch(JobsDocument, vars, { signal }) })
 */
import type { TypedDocumentString } from "./generated/graphql";

export class GraphQLRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    /** Seconds to wait, on a rate limit. */
    readonly retryAfter: number | null,
  ) {
    super(message);
    this.name = "GraphQLRequestError";
  }
}

type Body<T> = {
  data?: T | null;
  errors?: { message: string; extensions?: { code?: string; retryAfter?: number } }[];
};

export async function gqlFetch<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables,
  options: { signal?: AbortSignal; url?: string } = {},
): Promise<TResult> {
  const response = await fetch(options.url ?? "/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: document.toString(), variables }),
    signal: options.signal,
  });
  const body = (await response.json().catch(() => ({}))) as Body<TResult>;
  const error = body.errors?.[0];
  if (error || !response.ok || !body.data) {
    throw new GraphQLRequestError(
      error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      error?.extensions?.code ?? null,
      error?.extensions?.retryAfter ?? null,
    );
  }
  return body.data;
}
