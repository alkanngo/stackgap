import { afterEach, describe, expect, it, vi } from "vitest";
import { describeReply, runQuery } from "./run-query";

afterEach(() => vi.unstubAllGlobals());

const answer = (response: Response) => vi.stubGlobal("fetch", () => Promise.resolve(response));

describe("runQuery", () => {
  it("formats a JSON reply", async () => {
    answer(new Response('{"data":{"a":1}}', { status: 200 }));
    const reply = await runQuery("{ a }");
    expect(reply.body).toBe('{\n  "data": {\n    "a": 1\n  }\n}');
    expect(describeReply(reply)).toBe("HTTP 200");
  });

  it("says how long to wait after a rate limit", async () => {
    answer(new Response("{}", { status: 429, headers: { "Retry-After": "12" } }));
    expect(describeReply(await runQuery("{ a }"))).toBe(
      "HTTP 429: too many requests. Try again in 12 seconds.",
    );
  });

  it("shows a reply that is not JSON as it is", async () => {
    answer(new Response("Bad gateway", { status: 502 }));
    expect((await runQuery("{ a }")).body).toBe("Bad gateway");
  });
});
