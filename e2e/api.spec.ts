import { expect, test } from "./fixtures";

const gql = (query: string, headers: Record<string, string> = {}) => ({
  data: { query },
  headers: { "content-type": "application/json", ...headers },
});

test("stats agree with their sources", async ({ request }) => {
  const response = await request.post(
    "/api/graphql",
    gql("{ stats { liveAds scorableAds bySource { ads } } }", {
      origin: "https://elsewhere.example",
    }),
  );
  expect(response.status()).toBe(200);
  const { stats } = (await response.json()).data;
  expect(stats.liveAds).toBeGreaterThan(0);
  expect(stats.scorableAds).toBeLessThanOrEqual(stats.liveAds);
  const sum = stats.bySource.reduce((n: number, s: { ads: number }) => n + s.ads, 0);
  expect(sum).toBe(stats.liveAds);
  expect(response.headers()["access-control-allow-origin"]).toBe("https://elsewhere.example");
  expect(response.headers()["access-control-allow-credentials"]).toBeUndefined();
});

test("the schema can be introspected", async ({ request }) => {
  const response = await request.post(
    "/api/graphql",
    gql("{ __schema { queryType { name } mutationType { name } } }"),
  );
  expect((await response.json()).data.__schema.queryType.name).toBe("Query");
});

test("too deep and too costly queries are refused", async ({ request }) => {
  const aliases = Array.from({ length: 16 }, (_, i) => `a${i}: stats { liveAds }`).join(" ");
  const response = await request.post("/api/graphql", gql(`{ ${aliases} }`));
  const codes = (await response.json()).errors.map(
    (e: { extensions: { code: string } }) => e.extensions.code,
  );
  expect(codes).toContain("ALIAS_LIMIT");
});

test("an outside caller is limited and told when to return", async ({ request }) => {
  const send = () => request.post("/api/graphql", gql("{ __typename }"));
  // Up to two windows' worth: the minute may turn over part way through.
  let limited;
  for (let i = 0; i < 121 && !limited; i++) {
    const response = await send();
    if (response.status() === 429) limited = response;
  }
  expect(limited?.status()).toBe(429);
  expect(Number(limited!.headers()["retry-after"])).toBeGreaterThan(0);
  expect((await limited!.json()).errors[0].extensions.code).toBe("RATE_LIMITED");
});

test("another site cannot make a change", async ({ request }) => {
  const response = await request.post(
    "/api/graphql",
    gql('mutation { createReport(skills: ["react"]) { id } }', {
      origin: "https://elsewhere.example",
    }),
  );
  expect((await response.json()).errors[0].extensions.code).toBe("FORBIDDEN");
});

test("history downloads as CSV and rejects unknown skills", async ({ request }) => {
  const csv = await request.get("/trends.csv?data=sweden&skills=react");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toMatch(/^month,skill,status,ads,total_ads,raw_ads,share,reason\r\n/);
  expect((await request.get("/trends.csv?data=sweden&skills=no-such-skill")).status()).toBe(400);
  // Without `data` the file is what /trends opens on: Hacker News by quarter.
  const hn = await request.get("/trends.csv?skills=react");
  expect(hn.status()).toBe(200);
  expect(await hn.text()).toMatch(
    /^quarter,skill,posts,total_posts,share,threads,unfinished\r\n2016-Q1,react,/,
  );
  expect((await request.get("/trends.csv?skills=no-such-skill")).status()).toBe(400);
});

test("the field payload is revalidated by its ETag", async ({ request }) => {
  const first = await request.get("/api/field");
  expect(first.status()).toBe(200);
  const etag = first.headers()["etag"]!;
  const again = await request.get("/api/field", { headers: { "if-none-match": etag } });
  expect(again.status()).toBe(304);
});

test("robots and sitemap name the standing pages", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain("/sitemap.xml");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/jobs", "/trends", "/data", "/methods"]) {
    expect(sitemap).toContain(`${path}</loc>`);
  }
});
