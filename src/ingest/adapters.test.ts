import { describe, expect, test } from "vitest";
import { fetchAshby } from "./ashby";
import type { Board } from "./boards";
import { eligibility, limitsRegion } from "./geo";
import { fetchGreenhouse } from "./greenhouse";
import { htmlToText } from "./html";
import { createFetchJson } from "./http";
import { fetchPlatsbanken, stockholmToInstant } from "./platsbanken";
import { isTechRole } from "./roles";

// Hand-written payloads in the documented shapes; no real ads.
const board = (source: Board["source"]): Board => ({ source, token: "test", company: "Test Co" });
const respond = (body: unknown) => async () => body;

describe("html to text", () => {
  test("keeps headings, bullets and lines", () => {
    expect(
      htmlToText(
        "<h3>Krav</h3><ul><li><p>Java</p></li><li>Go &amp; C</li></ul><p><strong>Plus</strong></p>",
      ),
    ).toBe("## Krav\n- Java\n- Go & C\n## Plus");
    expect(htmlToText("<p>We <b>love</b> it<br>here</p>")).toBe("We love it\nhere");
  });
});

describe("greenhouse", () => {
  const job = (id: number, title: string, location: string, offices: string[] = []) => ({
    id,
    title,
    absolute_url: `https://example.test/jobs/${id}`,
    location: { name: location },
    offices: offices.map((name) => ({ name })),
    departments: [{ name: "Engineering" }],
    content: "&lt;p&gt;We write &lt;b&gt;Python&lt;/b&gt; services.&lt;/p&gt;",
    first_published: "2026-01-02T03:04:05-05:00",
    language: "en",
  });

  test("keeps eligible tech roles and normalises them", async () => {
    const result = await fetchGreenhouse(
      respond({
        jobs: [
          job(1, "Backend Engineer", "Madrid, Spain"),
          job(2, "Account Executive", "Madrid, Spain"),
          job(3, "Backend Engineer", "New York, NY"),
          job(4, "Data Engineer - contact Test Testsson", "Remote", ["Europe (Remote)"]),
          job(5, "Software Engineer", "Hybrid", ["Dubai"]),
          job(6, "Software Engineer", "Remote, US", ["Germany (Remote)"]),
          job(7, "Software Engineer", "Remote UK", ["Remote UK", "Remote Spain"]),
          job(8, "Software Engineer", "Remote UK", ["Remote UK"]),
        ],
        meta: { total: 8 },
      }),
      board("greenhouse"),
    );
    expect(result).toMatchObject({ fetched: 8, apiTotal: 8, complete: true, invalid: 0 });
    expect(result.ads.map((a) => a.externalId)).toEqual(["1", "4", "5", "7"]);
    expect(result.ads[0]).toMatchObject({
      city: "Madrid",
      country: "ES",
      workplace: "unknown",
      company: "Test Co",
      publishedAt: "2026-01-02T08:04:05.000Z",
      text: "We write Python services.",
    });
    expect(result.ads[1]).toMatchObject({ title: "Data Engineer", workplace: "remote" });
    expect(result.ads[2]).toMatchObject({ country: "AE", workplace: "hybrid" });
  });

  test("is incomplete when fewer jobs arrive than the total", async () => {
    const result = await fetchGreenhouse(
      respond({ jobs: [], meta: { total: 3 } }),
      board("greenhouse"),
    );
    expect(result.complete).toBe(false);
  });

  test("rejects an unexpected shape", async () => {
    await expect(fetchGreenhouse(respond({}), board("greenhouse"))).rejects.toThrow();
  });
});

describe("ashby", () => {
  const job = (id: string, over: Record<string, unknown>) => ({
    id,
    title: "Software Engineer",
    department: "Engineering",
    location: "Berlin",
    isListed: true,
    isRemote: true,
    workplaceType: "Remote",
    jobUrl: `https://example.test/${id}`,
    descriptionHtml: "<p>TypeScript</p>",
    ...over,
  });

  test("uses workplaceType and never isRemote", async () => {
    const result = await fetchAshby(
      respond({
        jobs: [
          job("a", {}),
          job("b", { workplaceType: "Hybrid" }),
          job("c", {
            location: "Remote - US",
            address: { postalAddress: { addressCountry: "United States" } },
          }),
          job("d", { workplaceType: "OnSite", location: "Barcelona" }),
          job("e", { isListed: false }),
          job("f", { workplaceType: null, location: "Remote, EMEA" }),
        ],
      }),
      board("ashby"),
    );
    expect(result.ads.map((a) => [a.externalId, a.workplace, a.country])).toEqual([
      ["a", "remote", "DE"],
      ["d", "onsite", "ES"],
      ["f", "remote", null],
    ]);
    expect(result).toMatchObject({ fetched: 6, apiTotal: null, complete: true });
  });
});

describe("location rule", () => {
  test.each([
    [["Madrid, Spain"], false, "ES"],
    [["Dubai"], false, "AE"],
    [["Remote, Germany"], true, "DE"],
    [["Home based - EMEA"], true, null],
    [["Remote"], true, null],
    [["Europe or US"], true, null],
    [["Remote, US", "Remote, Germany"], true, "DE"],
    [["Home based - Worldwide"], true, null],
    [["London; Barcelona"], false, "ES"],
  ])("accepts %j (remote %s)", (locations, remote, country) => {
    expect(eligibility({ locations, remote })).toMatchObject({ country });
  });

  test.each([
    [["London, UK"], false],
    [["Remote - US"], true],
    [["Remote, Americas"], true],
    [["Cambridge, MA"], true],
    [["Valencia, CA"], false],
    [["Remote, APAC"], true],
    [["Remote, US"], true],
    [["Remote, UK"], true],
    [["Remote - Switzerland"], true],
    [["Remote", "United States"], true],
    [["Anywhere in the United States"], true],
    [["Remote, Anywhere in LATAM"], true],
  ])("rejects %j (remote %s)", (locations, remote) => {
    expect(eligibility({ locations, remote })).toBeNull();
  });
});

describe("the stored place is one real place", () => {
  const at = (name: string, city: string, country: string) => ({ name, city, country });

  test.each([
    // A foreign main office and an eligible second one: the second is stored, whole.
    [[at("Berlin", "Berlin", "Germany"), at("Spain", "", "Spain")], false, "ES", null],
    [
      [at("London", "London", "United Kingdom"), at("Madrid", "Madrid", "Spain")],
      false,
      "ES",
      "Madrid",
    ],
    [["London, UK", "Spain (Remote)"], true, "ES", null],
    [["Berlin", "Barcelona, Spain"], false, "ES", "Barcelona"],
    [["Remote UK", "Remote Poland"], true, "PL", null],
    [["Germany"], true, "DE", null],
    [["Remote - EMEA"], true, null, null],
    [["Toledo, Spain"], false, "ES", "Toledo"],
    [["Remote, Spain"], true, "ES", null],
    [["Amsterdam or Paris"], true, "NL", "Amsterdam"],
    // An address that contradicts the location's own name is not used.
    [[at("Spain", "London", "United Kingdom")], false, "ES", null],
    [[at("Madrid Office", "London", "Spain")], false, "ES", "Madrid"],
  ])("%j", (locations, remote, country, city) => {
    expect(eligibility({ locations, remote })).toMatchObject({ country, city });
  });
});

describe("a bare Remote", () => {
  test.each([
    "You must be based in the US.",
    "This role is remote within the United States.",
    "Candidates should be authorized to work in Canada.",
    "US only.",
    "We are looking for US-based candidates.",
    "Backend Engineer (Remote - US)",
    "You must work Pacific Time hours.",
  ])("is limited by %s", (text) => {
    expect(limitsRegion(text)).toBe(true);
    expect(eligibility({ locations: ["Remote"], remote: true, text })).toBeNull();
  });

  test.each([
    "We are a US-based company with a team across the world.",
    "Work from anywhere. Our customers are in the US.",
    "You can be based in Europe or in the US.",
    "Remote, anywhere.",
    "For US-based applicants: this role is covered by a union agreement.",
    "The pay range for applicants based within the United States is higher.",
    "We target time zones between UTC-8 and UTC+3, with overlap with US Eastern Time.",
  ])("stays open with %s", (text) => {
    expect(eligibility({ locations: ["Remote"], remote: true, text })).toMatchObject({
      country: null,
    });
  });
});

describe("role rule", () => {
  test("separates technical titles from the rest", () => {
    expect(isTechRole("Senior Site Reliability Engineer", "")).toBe(true);
    expect(isTechRole("Staff, Payments", "Engineering")).toBe(true);
    expect(isTechRole("Engineering Recruiter", "Engineering")).toBe(false);
    expect(isTechRole("Product Designer", "Engineering")).toBe(false);
    expect(isTechRole("Office Coordinator", "Operations")).toBe(false);
  });
});

/** Answers like Jobsearch: inclusive date bounds, oldest first, offsets. */
function platsbanken(dates: string[], onRequest: (url: URL, all: string[]) => void = () => {}) {
  const all = [...dates];
  const urls: URL[] = [];
  const http = async (value: string) => {
    const url = new URL(value);
    urls.push(url);
    onRequest(url, all);
    const after = url.searchParams.get("published-after");
    const before = url.searchParams.get("published-before");
    const matching = all.filter((d) => (!after || d >= after) && (!before || d <= before)).sort();
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit"));
    return {
      total: { value: matching.length },
      hits: matching.slice(offset, offset + limit).map((d) => ({
        id: d.replace(/\D/g, ""),
        headline: "Utvecklare",
        publication_date: d,
        description: { text: "Vi söker dig som kan Java." },
        employer: { name: "Test AB" },
        workplace_address: { municipality: "Lund", country: "Sverige" },
        workplace_model: { label: "Distansarbete" },
      })),
    };
  };
  return { http, urls };
}
const stamp = (minute: number) =>
  new Date(Date.UTC(2026, 0, 1) + minute * 60_000 * 97).toISOString().slice(0, 19);
const options = { now: Date.UTC(2026, 5, 1), windowLimit: 150 };

describe("platsbanken windows", () => {
  test("splits until every window is under the limit and loses nothing", async () => {
    const dates = Array.from({ length: 700 }, (_, i) => stamp(i));
    const api = platsbanken(dates);
    const result = await fetchPlatsbanken(api.http, options);
    expect(result).toMatchObject({ complete: true, apiTotal: 700, fetched: 700 });
    expect(result.ads).toHaveLength(700);
    expect(result.ads[0]).toMatchObject({ country: "SE", workplace: "remote", language: null });
    // No page beyond the first is ever asked of a window that had to be split.
    const offsets = api.urls.map((u) => Number(u.searchParams.get("offset")));
    expect(Math.max(...offsets)).toBeLessThan(150);
  });

  test("includes ads published while fetching", async () => {
    let added = false;
    const api = platsbanken(
      Array.from({ length: 300 }, (_, i) => stamp(i)),
      (url, all) => {
        if (!added && url.searchParams.get("offset") === "90") {
          all.push(stamp(400));
          added = true;
        }
      },
    );
    const result = await fetchPlatsbanken(api.http, options);
    expect(result).toMatchObject({ complete: true, fetched: 301, apiTotal: 301 });
  });

  test("reads a window again when a removal shifted its pages", async () => {
    let removed = false;
    const api = platsbanken(
      Array.from({ length: 140 }, (_, i) => stamp(i)),
      (url, all) => {
        if (!removed && url.searchParams.get("offset") === "90") {
          all.shift();
          removed = true;
        }
      },
    );
    const result = await fetchPlatsbanken(api.http, options);
    expect(result.complete).toBe(true);
    // Every ad still published was read, including the one that moved to the first page.
    expect(result.fetched).toBe(140);
  });

  test("is incomplete when one second holds more than a window", async () => {
    const api = platsbanken(Array.from({ length: 200 }, () => stamp(1)));
    expect((await fetchPlatsbanken(api.http, options)).complete).toBe(false);
  });

  test("converts Swedish local time", () => {
    expect(stockholmToInstant("2026-01-15T12:00:00")).toBe("2026-01-15T11:00:00.000Z");
    expect(stockholmToInstant("2026-07-15T12:00:00")).toBe("2026-07-15T10:00:00.000Z");
  });
});

describe("http", () => {
  const response = (status: number, body = {}, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers });

  test("retries with growing, jittered delays and a plain user agent", async () => {
    const waits: number[] = [];
    const replies = [
      response(503),
      response(429, {}, { "retry-after": "7" }),
      response(200, { ok: 1 }),
    ];
    const agents: (string | null)[] = [];
    const http = createFetchJson({
      fetch: async (_url, init) => {
        agents.push(new Headers(init?.headers).get("user-agent"));
        return replies.shift()!;
      },
      sleep: async (ms) => void waits.push(ms),
      random: () => 0.5,
    });
    await expect(http("https://example.test/x")).resolves.toEqual({ ok: 1 });
    expect(waits).toEqual([500, 7000]);
    expect(agents[0]).toBe("stackgap-ingest");
  });

  test("gives up after the last attempt and never retries a 404", async () => {
    let calls = 0;
    const failing = (status: number) =>
      createFetchJson({
        attempts: 3,
        fetch: async () => (calls++, response(status)),
        sleep: async () => {},
      })("https://example.test/x");
    await expect(failing(500)).rejects.toThrow("HTTP 500");
    expect(calls).toBe(3);
    await expect(failing(404)).rejects.toThrow("HTTP 404");
    expect(calls).toBe(4);
  });
});
