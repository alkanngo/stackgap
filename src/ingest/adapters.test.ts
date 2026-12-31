import { describe, expect, test } from "vitest";
import { fetchAshby } from "./ashby";
import type { Board } from "./boards";
import { parsePlaces, placesOf } from "./geo";
import { detectLanguage } from "./language";
import { fetchLever } from "./lever";
import { fetchGreenhouse } from "./greenhouse";
import { htmlToText } from "./html";
import { createFetchJson } from "./http";
import { fetchPlatsbanken, stockholmToInstant } from "./platsbanken";
import { isOfficeJob, isTechRole } from "./roles";

// Hand-written payloads in the documented shapes; no real ads.
const board = (source: Board["source"]): Board => ({ source, token: "test", company: "Test Co" });
const respond = (body: unknown) => async () => body;
const label = (p: { city: string | null; country: string | null; area: string | null }) =>
  [p.city, p.country, p.area].filter(Boolean).join(" ");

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

  test("keeps tech roles anywhere in the world, with every place", async () => {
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
          job(8, "Software Engineer", "Remote", ["San Francisco"]),
          job(9, "Distributed Systems Engineer", "Bangalore, Karnataka; Singapore"),
        ],
        meta: { total: 9 },
      }),
      board("greenhouse"),
    );
    expect(result).toMatchObject({ fetched: 9, apiTotal: 9, complete: true, invalid: 0 });
    expect(
      result.ads.map((a) => [a.externalId, a.workplace, a.locations.map(label).join(" + ")]),
    ).toEqual([
      ["1", "unknown", "Madrid ES europe"],
      ["3", "unknown", "New York US north-america"],
      // A bare "Remote" takes the whole area an office names, and no office's home town.
      ["4", "remote", "europe"],
      ["5", "hybrid", "Dubai AE elsewhere"],
      // A clear location wins over the offices.
      ["6", "remote", "US north-america"],
      ["7", "remote", "GB europe"],
      ["8", "remote", ""],
      ["9", "unknown", "Bengaluru IN asia-pacific + SG asia-pacific"],
    ]);
    expect(result.ads[0]).toMatchObject({
      city: "Madrid",
      country: "ES",
      company: "Test Co",
      publishedAt: "2026-01-02T08:04:05.000Z",
      text: "We write Python services.",
    });
    expect(result.ads[2]).toMatchObject({ title: "Data Engineer", city: null, country: null });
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
          job("f", {
            workplaceType: null,
            location: "Remote, EMEA",
            secondaryLocations: [
              {
                location: "HQ",
                address: {
                  postalAddress: {
                    addressCountry: "United Kingdom",
                    addressLocality: "Cambridge",
                  },
                },
              },
            ],
          }),
        ],
      }),
      board("ashby"),
    );
    expect(
      result.ads.map((a) => [a.externalId, a.workplace, a.locations.map(label).join(" + ")]),
    ).toEqual([
      ["a", "remote", "Berlin DE europe"],
      ["b", "hybrid", "Berlin DE europe"],
      ["c", "remote", "US north-america"],
      ["d", "onsite", "Barcelona ES europe"],
      ["f", "remote", "Cambridge GB europe"],
    ]);
    expect(result).toMatchObject({ fetched: 6, apiTotal: null, complete: true });
  });
});

describe("lever", () => {
  const posting = (id: string, over: Record<string, unknown>) => ({
    id,
    text: "Software Engineer",
    hostedUrl: `https://example.test/${id}`,
    createdAt: Date.UTC(2026, 0, 2),
    categories: { department: "Engineering", location: "Tokyo", allLocations: ["Tokyo"] },
    country: "JP",
    workplaceType: "hybrid",
    description: "<div>We build things.</div>",
    lists: [{ text: "Requirements", content: "<li>Java</li><li>Docker</li>" }],
    additional: "<div>Welcome.</div>",
    ...over,
  });

  test("reads the lists under their headings, every location and the country", async () => {
    const result = await fetchLever(
      respond([
        posting("a", {}),
        posting("b", {
          categories: { location: "HQ", allLocations: ["HQ", "Sydney", "Remote - India"] },
          country: "AU",
          workplaceType: "remote",
        }),
        posting("c", { text: "Account Executive" }),
        posting("d", { categories: { location: "Remote" }, country: null, workplaceType: null }),
      ]),
      board("lever"),
    );
    expect(result).toMatchObject({ fetched: 4, apiTotal: null, complete: true, invalid: 0 });
    expect(
      result.ads.map((a) => [a.externalId, a.workplace, a.locations.map(label).join(" + ")]),
    ).toEqual([
      ["a", "hybrid", "Tokyo JP asia-pacific"],
      // The posting's country belongs to its main location only.
      ["b", "remote", "Sydney AU asia-pacific + IN asia-pacific"],
      ["d", "remote", ""],
    ]);
    expect(result.ads[0]).toMatchObject({
      source: "lever",
      publishedAt: "2026-01-02T00:00:00.000Z",
      text: "We build things.\n## Requirements\n- Java\n- Docker\nWelcome.",
    });
  });
});

describe("where a location string is", () => {
  test.each([
    ["Madrid, Spain", "Madrid ES europe"],
    ["Dubai", "Dubai AE elsewhere"],
    ["Remote, Germany", "DE europe"],
    ["Home based - EMEA", "europe"],
    ["Remote", ""],
    ["Europe or US", "europe + US north-america"],
    ["Remote, US", "US north-america"],
    ["Home based - Worldwide", ""],
    ["Anywhere", ""],
    ["London; Barcelona", "London GB europe + Barcelona ES europe"],
    ["London, UK", "London GB europe"],
    ["London, ON", "London CA north-america"],
    ["London, CA", "London CA north-america"],
    ["Remote - US", "US north-america"],
    ["Remote, Americas", "north-america + elsewhere"],
    ["Cambridge, MA", "Cambridge US north-america"],
    ["Cambridge, UK", "Cambridge GB europe"],
    ["Cambridge", ""],
    ["Birmingham", ""],
    ["Birmingham, AL", "Birmingham US north-america"],
    ["San José", ""],
    ["San José, Costa Rica", "San Jose CR elsewhere"],
    ["San Jose, CA", "San Jose US north-america"],
    ["Valencia, CA", "Valencia US north-america"],
    ["San Francisco, CA", "San Francisco US north-america"],
    ["Toronto, CA", "Toronto CA north-america"],
    ["CA", ""],
    ["Remote, CA", ""],
    ["Georgia", ""],
    ["Atlanta, Georgia", "Atlanta US north-america"],
    ["Tbilisi, Georgia", "Tbilisi GE elsewhere"],
    ["Indianapolis, IN", "Indianapolis US north-america"],
    ["Bangalore, IN", "Bengaluru IN asia-pacific"],
    ["IN - Bangalore", "Bengaluru IN asia-pacific"],
    ["Bangalore, Karnataka", "Bengaluru IN asia-pacific"],
    ["Berlin, DE", "Berlin DE europe"],
    ["Wilmington, DE", ""],
    ["Paris, TX", "Paris US north-america"],
    ["Washington, D.C.", "Washington D.C. US north-america"],
    ["New York or Remote", "New York US north-america"],
    ["US-NYC", "New York US north-america"],
    ["US-CA-Menlo Park", "Menlo Park US north-america"],
    ["SF / NYC", "San Francisco US north-america + New York US north-america"],
    ["New York, NY & London", "New York US north-america + London GB europe"],
    ["HQ", ""],
    ["Hybrid - Berlin", "Berlin DE europe"],
    ["APAC", "asia-pacific"],
    ["EMEA", "europe"],
    ["LATAM", "elsewhere"],
    ["Remote, Europe", "europe"],
    ["Remote, APAC", "asia-pacific"],
    ["Remote - Switzerland", "CH europe"],
    ["Anywhere in the United States", "US north-america"],
    ["Toledo, Spain", "Toledo ES europe"],
    ["Toledo", ""],
    ["Sydney, NSW", "Sydney AU asia-pacific"],
    ["Melbourne, Victoria, Australia", "Melbourne AU asia-pacific"],
    ["東京", "Tokyo JP asia-pacific"],
    ["Deutschland", "DE europe"],
    ["Amsterdam or Paris", "Amsterdam NL europe + Paris FR europe"],
    ["Join us", ""],
    ["Amsterdam, NH", "Amsterdam NL europe"],
    ["CH - Shanghai, China", "Shanghai CN asia-pacific"],
    ["Wallops Island, VA", "Wallops Island US north-america"],
    ["New York, NY; New York", "New York US north-america"],
    ["San Francisco Office (Fremont St)", "San Francisco US north-america"],
    ["Herzliya, Tel Aviv District, Israel", "Herzliya IL elsewhere"],
    ["IN-Bangalore-MSO", "Bengaluru IN asia-pacific"],
    ["CA-Ontario-Toronto", "Toronto CA north-america"],
    ["DE-Berlin-Trion Building", "Berlin DE europe"],
    ["NY office", "US north-america"],
    ["Oakland, California, United States, AMER", "Oakland US north-america"],
    ["New England, United States", "US north-america"],
    ["Washington, District of Columbia, United States", "Washington D.C. US north-america"],
  ])("%s", (location, expected) => {
    expect(parsePlaces(location).map(label).join(" + ")).toBe(expected);
  });

  test("a structured address fills what the words leave open and never overrules them", () => {
    const at = (name: string, city: string, country: string) => ({ name, city, country });
    const read = (location: Parameters<typeof placesOf>[0][number]) =>
      placesOf([location]).map(label).join(" + ");
    expect(read(at("Berlin", "Berlin", "Germany"))).toBe("Berlin DE europe");
    expect(read(at("Spain", "London", "United Kingdom"))).toBe("ES europe");
    expect(read(at("Madrid Office", "London", "Spain"))).toBe("Madrid ES europe");
    expect(read(at("HQ", "London", "United Kingdom"))).toBe("London GB europe");
    expect(read(at("Cambridge", "Cambridge", "United Kingdom"))).toBe("Cambridge GB europe");
    expect(read(at("Remote", "", "United States"))).toBe("US north-america");
  });
});

describe("a bare Remote", () => {
  // The ad text is never read for a place: not for a limit, not for a guess.
  test.each([
    "You must be based in the US.",
    "This role is remote within the United States.",
    "Candidates should be authorized to work in Canada.",
    "We are a US-based company with a team across the world.",
    "You can be based in Europe or in the US.",
    "You must work Pacific Time hours.",
  ])("stays unknown beside %s", async (text) => {
    const result = await fetchAshby(
      respond({
        jobs: [
          {
            id: "a",
            title: "Software Engineer",
            location: "Remote",
            workplaceType: "Remote",
            jobUrl: "https://example.test/a",
            descriptionHtml: `<p>${text}</p>`,
          },
        ],
      }),
      board("ashby"),
    );
    expect(result.ads[0]).toMatchObject({ workplace: "remote", country: null, locations: [] });
  });
});

describe("language", () => {
  // Invented sentences.
  test.each([
    ["en", "We are looking for you to join the team and work with our data."],
    ["sv", "Vi söker dig som vill arbeta med oss och utveckla system för våra kunder."],
    [
      "de",
      "Wir suchen eine Person für unser Team, die mit uns die Plattform weiterentwickelt und betreibt.",
    ],
    [
      "fr",
      "Nous recherchons une personne pour rejoindre notre équipe et travailler sur les données avec vous.",
    ],
    [
      "es",
      "Buscamos una persona para el equipo que trabaje con los datos de nuestros clientes en Madrid.",
    ],
    [
      "pt",
      "Procuramos uma pessoa para o nosso time que trabalhe com os dados dos clientes em nossa empresa.",
    ],
    ["it", "Cerchiamo una persona per il nostro team che lavori con i dati della nostra azienda."],
    [
      "nl",
      "Wij zoeken een collega voor het team die met ons aan de producten van onze klanten werkt.",
    ],
    [
      "pl",
      "Szukamy osoby do zespołu, która będzie pracować z danymi i rozwijać system dla naszej firmy oraz klientów.",
    ],
    [
      "da",
      "Vi søger en kollega, som vil arbejde med os og udvikle systemer til vores kunder af høj kvalitet.",
    ],
    [
      "no",
      "Vi søker en kollega som vil jobbe med oss og utvikle systemer for våre kunder, og lære av å være her.",
    ],
    ["fi", "Olet kehittäjä ja haluat tehdä töitä meidän kanssa sekä oppia uutta, että kehittyä."],
    [
      "ja",
      "私たちのチームでソフトウェアを開発するエンジニアを募集しています。AWSとTypeScriptを使います。",
    ],
    ["zh", "我们正在招聘软件工程师，负责开发和维护平台服务，要求熟悉分布式系统和数据库。"],
    ["ko", "우리 팀에서 함께 플랫폼 서비스를 개발하고 운영할 백엔드 엔지니어를 찾고 있습니다."],
  ])("reads %s", (code, text) => {
    expect(detectLanguage(text)).toBe(code);
  });

  test("is null when not clear", () => {
    expect(detectLanguage("Java, Docker, Kubernetes")).toBeNull();
    expect(detectLanguage("")).toBeNull();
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

  // Titles in the shapes the boards use.
  test.each([
    "Software Engineer, Financial Platform",
    "Senior Data Engineer, Marketing & GTM",
    "Staff Data Scientist, Financial Crime",
    "Solutions Engineer, Embedded Finance",
    "Senior Sales Engineer, DACH",
    "Electrical Engineering Software Engineer",
    "シニア MLOpsエンジニア",
    "资深服务端工程师(Golang)",
    "Desenvolvedor Backend",
    "Senior Solutions Architect (Pre-Sales)",
    "Développeur Java",
  ])("takes %s", (title) => {
    expect(isTechRole(title, "")).toBe(true);
  });

  test.each([
    ["Product Marketing Engineer", "Marketing"],
    ["Recruiter, Software Engineering", "People"],
    ["GTM Engineer", "Sales"],
    ["Legal Engineer", "Legal"],
    ["Senior Mechanical Engineer", "Engineering"],
    ["Electrical Engineer II", "Electrical Engineering"],
    ["Manufacturing Engineer", "Engineering"],
    ["Chief of Staff, Compute Architecture", "Technology"],
    ["Commissioning Lead - Data Centers", "Data Center Business"],
    ["Trainingsentwickler (m/w/d)", "Operations"],
    ["Inside Business Developer B2B", "Business Development"],
    ["Data Center Physical Security Lead", "Security"],
    ["Senior User Experience Researcher", "Product & Design"],
    ["Engineer, Technical Services", "Pharmacy Sterile Compounding"],
    ["廠務設備工程師", "Facilities"],
  ])("leaves %s", (title, department) => {
    expect(isTechRole(title, department)).toBe(false);
  });

  // A level in a technical department is not enough: the title must be about something technical.
  test.each([
    ["Head of IT", "Engineering"],
    ["Data Science Manager, Activity Ranking", "Data"],
    ["Engineering Manager", "Engineering"],
    ["Research Intern (PhD), Safety and Alignment", "Research"],
    ["Manager, Red Team", "Engineering"],
    ["Lead Analyst, Insider Threat", "Security"],
    ["Director of Enterprise Technology", "Engineering"],
  ])("takes %s of %s", (title, department) => {
    expect(isTechRole(title, department)).toBe(true);
  });

  test.each([
    ["Warehouse Logistics Team Lead", "Product & Infrastructure"],
    ["Associate Manager, Growth Strategy & Operations – Restaurant Supply", "Platform Operations"],
    ["Client Lead", "Media & Data"],
    ["Associate Director, SEM", "Media & Data"],
    ["EHS Lead: LifeScience R&D Labs", "Security"],
    ["Player Safety Manager", "Player Platform"],
    ["Site Selection Manager, Nordics", "Infrastructure"],
    ["Director, Trust & Safety", "Security"],
  ])("leaves %s of %s", (title, department) => {
    expect(isTechRole(title, department)).toBe(false);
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

describe("jobs that a technical word carries along", () => {
  test.each([
    ["Technical Sourcer, Applied Engineering Leadership", "People Recruiting"],
    ["HR Business Partner - Product & Engineering", "Corporate"],
    ["Manager, HR Business Partner, Engineering and Product", "Engineering"],
    ["Compensation Business Partner, Engineering", "People"],
    ["Data Cloud Account Partner", "Sales"],
    ["Market Researcher", "User Research and Product Operations"],
    ["Researcher", "Marketing"],
    ["Manager, Network Contracting", "Business Operations"],
    ["Agricultural Scientist", "Software Engineering Data"],
    ["R&D Senior Formulation Developer", "Operations"],
    ["Internal Auditor", "Internal Audit"],
    ["Senior QA Specialist", "Operations & Supply Chain"],
  ])("leaves %s (%s)", (title, department) => {
    expect(isTechRole(title, department)).toBe(false);
  });

  test.each([
    ["Research Scientist, Foundation Models", "Research"],
    ["Senior Security Auditor", "Security"],
    ["Manager, Software and Digital Assets Technology Audit", "Internal Audit"],
    ["Principal Information Security Partner", "Engineering"],
    ["Security Analyst, Compliance", "IT"],
    ["Senior IT Systems Engineer - Compliance", "Data Center Business IT"],
    ["Software Engineer, Compensation Systems", "Engineering"],
    ["Senior Sourcing Security Assurance Analyst", "Information Security"],
    ["LLM Researcher", "Machine Learning"],
  ])("takes %s (%s)", (title, department) => {
    expect(isTechRole(title, department)).toBe(true);
  });
});

describe("Platsbanken titles of other jobs", () => {
  test.each([
    "Sales Representative",
    "Digital Marketing Specialist – B2C, SEO & GEO",
    "Project assistant in intelligent aeroelastics and acoustics",
    "Projektassistent",
  ])("leaves %s", (title) => {
    expect(isOfficeJob(title)).toBe(true);
  });

  test.each([
    "Sales Engineer",
    "Marketing Data Analyst",
    "Butiksansvarig / Säljare / Tekniker med Sälj, Data och IT-kompetens",
    "IT-koordinator",
    "Projektkoordinator inom AI",
  ])("takes %s", (title) => {
    expect(isOfficeJob(title)).toBe(false);
  });
});

describe("a Greenhouse job whose location text names no place", () => {
  const read = async (location: string, offices: string[]) => {
    const jobs = [
      {
        id: 1,
        title: "Software Engineer",
        absolute_url: "https://example.test/1",
        location: { name: location },
        offices: offices.map((name) => ({ name })),
        content: "Python",
        first_published: "2026-12-01T00:00:00Z",
      },
    ];
    const result = await fetchGreenhouse(async () => ({ jobs }), {
      source: "greenhouse",
      token: "acme",
      company: "Acme",
    });
    return result.ads[0]!.locations.map((l) => l.city ?? l.country ?? l.area);
  };

  test("is placed by its offices", async () => {
    expect(await read("Distributed; Hybrid", ["Austin", "Denver"])).toEqual(["Austin", "Denver"]);
    expect(await read("Acme Towers", ["London"])).toEqual(["London"]);
  });

  test("is not placed by a group of offices", async () => {
    expect(await read("Acme Towers", ["All offices", "EMEA", "Distributed"])).toEqual([]);
  });
});

describe("a city field that names a country or a state", () => {
  const read = (city: string, country: string, region: string = city) =>
    placesOf([{ name: "", city, region, country }]).map((p) => [p.city, p.region, p.country]);

  test("is no city", () => {
    expect(read("Poland", "Poland")).toEqual([[null, null, "PL"]]);
    expect(read("Polska", "Poland")).toEqual([[null, null, "PL"]]);
    expect(read("England", "United Kingdom", "London")).toEqual([[null, "London", "GB"]]);
    expect(read("Virginia", "United States")).toEqual([[null, "Virginia", "US"]]);
  });

  test("stays where the city is real", () => {
    expect(read("Singapore", "Singapore")[0]![0]).toBe("Singapore");
    expect(read("New York", "United States")[0]![0]).toBe("New York");
    expect(read("Mexico City", "Mexico")[0]![0]).toBe("Mexico City");
    expect(read("Berlin", "Germany")[0]![0]).toBe("Berlin");
  });
});
