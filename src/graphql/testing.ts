/** Test support: sends HTTP requests through the real handler. */
import { handleGraphQL } from "./handler";

export const ENDPOINT = "http://localhost:3203/api/graphql";

let client = 0;
/** A fresh address for each call, so that only rate limit tests run into rate limits. */
export const freshAddress = () => `203.0.113.${++client % 250}-${client}`;

export type GqlResponse<T = Record<string, unknown>> = {
  status: number;
  headers: Headers;
  data: T;
  errors: { message: string; extensions?: Record<string, unknown> }[] | undefined;
};

export async function gql<T = Record<string, unknown>>(
  query: string,
  variables?: Record<string, unknown>,
  headers: Record<string, string> = {},
  url: string = ENDPOINT,
): Promise<GqlResponse<T>> {
  const response = await handleGraphQL(
    new Request(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "x-forwarded-for": freshAddress(),
        ...headers,
      },
      body: JSON.stringify({ query, variables }),
    }),
  );
  const body = (await response.json()) as Omit<GqlResponse<T>, "status" | "headers">;
  return { status: response.status, headers: response.headers, ...body };
}
