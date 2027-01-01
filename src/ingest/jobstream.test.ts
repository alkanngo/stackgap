import { describe, expect, test } from "vitest";
import { createOpenStream, USER_AGENT } from "./http";
import { arrayItems, CutBodyError } from "./json-array";
import {
  FIELD_OCCUPATIONS,
  fetchPlatsbanken,
  localTime,
  OVERLAP_MS,
  SNAPSHOT_URL,
  WHOLE_SET_MS,
} from "./platsbanken";
import { chunked, hit, removal, source } from "./platsbanken.fixtures";

const read = async (text: string, size = 7) => {
  const items: unknown[] = [];
  for await (const item of arrayItems(chunked(text, size))) items.push(JSON.parse(item));
  return items;
};

const tricky = [
  { a: 'quote " brace } bracket ] and backslash \\', b: [{ c: "å" }] },
  { a: "\\\\", b: {} },
];

describe("reading a JSON array", () => {
  test("gives every item, wherever the chunks end", async () => {
    for (const text of [JSON.stringify(tricky), JSON.stringify(tricky, null, 2)]) {
      for (const size of [1, 2, 3, 5, 11, 4096]) {
        expect(await read(text, size)).toEqual(tricky);
      }
    }
    expect(await read(" []\n")).toEqual([]);
  });

  test("knows a cut body wherever it was cut", async () => {
    const whole = JSON.stringify(tricky);
    for (let length = 0; length < whole.length; length++) {
      await expect(read(whole.slice(0, length))).rejects.toThrow(CutBodyError);
    }
    // One item on each line, cut at the end of a line: no closing bracket.
    await expect(read('[{"id":1},\n{"id":2},\n')).rejects.toThrow("body cut after 2 items");
  });

  test("refuses a body that is not an array", async () => {
    await expect(read('{"message":"error"}')).rejects.toThrow("not a JSON array");
  });
});

const now = Date.parse("2026-12-31T12:00:00Z");
const ids = (result: { ads: { externalId: string }[] }) => result.ads.map((a) => a.externalId);
const after = (url: string) => new URL(url).searchParams.get("updated-after");

describe("platsbanken from JobStream", () => {
  test("loads the snapshot and then the stream from just before it began", async () => {
    const api = source({
      snapshot: [hit("1"), hit("2"), hit("3")],
      stream: [removal("2"), hit("4"), hit("3", { headline: "Changed Developer" })],
    });
    const result = await fetchPlatsbanken(api.open, { now });
    expect(result).toMatchObject({ mode: "full", complete: true, apiTotal: null, fetched: 6 });
    expect(ids(result)).toEqual(["1", "3", "4"]);
    expect(result.removed).toEqual(["2"]);
    expect(result.ads[1]!.title).toBe("Changed Developer");
    expect(api.asked[0]).toBe(SNAPSHOT_URL);
    expect(api.asked).toHaveLength(2);
    expect(after(api.asked[1]!)).toBe(localTime(now - OVERLAP_MS));
    expect(api.asked[1]).toContain("occupation-concept-id=apaJ_2ja_LuF");
    // The API leaves the workplace empty, and nothing is read from the text.
    expect(result.ads[0]!.workplace).toBe("unknown");
  });

  test("keeps the field, and the occupations the taxonomy also places in it", async () => {
    const other = { concept_id: "NYW6_mP6_vwf" };
    const api = source({
      snapshot: [
        hit("1"),
        hit("2", { occupation_field: other }),
        hit("3", { occupation_field: other, occupation: { concept_id: FIELD_OCCUPATIONS[1] } }),
        hit("4", { occupation_field: [other, { concept_id: "apaJ_2ja_LuF" }] }),
        hit("5", { occupation_field: null, occupation: null }),
        // Another field's ad that only mentions the id.
        hit("6", { occupation_field: other, headline: "apaJ_2ja_LuF" }),
      ],
      stream: [hit("1", { occupation_field: other })],
    });
    const result = await fetchPlatsbanken(api.open, { now });
    expect(ids(result)).toEqual(["3", "4"]);
    // An ad that the stream shows outside the field is gone from it.
    expect(result.removed).toEqual(["1"]);
  });

  test("reads the stream since the last run, minus the overlap", async () => {
    const since = now - 86_400_000;
    const api = source({ stream: [removal("1"), hit("1"), hit("2"), removal("3")] });
    const result = await fetchPlatsbanken(api.open, { since, now });
    expect(result).toMatchObject({ mode: "stream", complete: true });
    expect(ids(result)).toEqual(["1", "2"]);
    expect(result.removed).toEqual(["3"]);
    expect(api.asked).toHaveLength(1);
    expect(after(api.asked[0]!)).toBe(localTime(since - OVERLAP_MS));
    expect(localTime(Date.parse("2026-07-01T00:00:00Z"))).toBe("2026-07-01T02:00:00");
  });

  test("completes a cut snapshot from the whole stream, in one request", async () => {
    const api = source({
      snapshot: [hit("1"), hit("9")],
      cutSnapshot: true,
      stream: [hit("1"), hit("2")],
    });
    const result = await fetchPlatsbanken(api.open, { now });
    expect(result).toMatchObject({ mode: "full", complete: true });
    expect(result.note).toContain("body cut after 2 items");
    // Nothing of the cut snapshot is kept.
    expect(ids(result)).toEqual(["1", "2"]);
    expect(api.asked).toHaveLength(2);
    expect(after(api.asked[1]!)).toBe(localTime(now - WHOLE_SET_MS));
  });

  test("gives nothing when the stream is cut or of another shape", async () => {
    const since = now - 1;
    const cut = source({ stream: [hit("1")], cutStream: true });
    await expect(fetchPlatsbanken(cut.open, { since, now })).rejects.toThrow(CutBodyError);
    await expect(
      fetchPlatsbanken(source({ stream: [{ message: "x" }] }).open, { since, now }),
    ).rejects.toThrow();
    // With an id it is counted and skipped (run.test.ts holds the limit).
    const odd = source({ stream: [hit("1", { headline: 5 })] });
    expect(await fetchPlatsbanken(odd.open, { since, now })).toMatchObject({
      ads: [],
      removed: [],
      invalid: 1,
      invalidIds: ["1"],
    });
  });

  test("takes sole traders' names out and leaves office jobs", async () => {
    const api = source({
      stream: [
        hit("1", { employer: { name: "Example, Jane" } }),
        hit("2", { headline: "Sales Representative" }),
      ],
    });
    const result = await fetchPlatsbanken(api.open, { since: now, now });
    expect(result.ads.map((a) => a.company)).toEqual(["Sole trader (name not kept)"]);
    expect(result.removed).toEqual(["2"]);
  });
});

describe("opening a stream", () => {
  test("names itself, waits a minute after 429 and gives up on a refusal", async () => {
    const waits: number[] = [];
    const agents: (string | null)[] = [];
    const replies = [new Response("", { status: 429 }), new Response("[]")];
    const open = createOpenStream({
      fetch: async (_url, init) => {
        agents.push(new Headers(init?.headers).get("user-agent"));
        return replies.shift()!;
      },
      sleep: async (ms) => void waits.push(ms),
    });
    const parts: Uint8Array[] = [];
    for await (const part of await open("https://example.test/stream")) parts.push(part);
    expect(Buffer.concat(parts).toString()).toBe("[]");
    expect(waits).toEqual([60_000]);
    expect(agents[0]).toBe(USER_AGENT);
    expect(USER_AGENT).toBe("stackgap-ingest (+https://github.com/alkanngo/stackgap)");
    const refused = createOpenStream({ fetch: async () => new Response("", { status: 400 }) });
    await expect(refused("https://example.test/stream")).rejects.toThrow("HTTP 400");
  });
});
