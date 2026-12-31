/**
 * Records the live ads of DATABASE_URL into e2e/snapshot/ads.json.gz, without anything that could
 * be a contact detail, and adds the made-up edge ads. Run by hand, only to renew the snapshot.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";
import postgres from "postgres";
import { REQUIREMENTS } from "../src/contract";
import { WINDOW_DAYS } from "../src/ingest/live-set";
import { TAXONOMY } from "../src/lib/skills/taxonomy";
import {
  holdsContact,
  isEdge,
  SNAPSHOT_FILE,
  type SnapshotAd,
  type SnapshotSkill,
} from "./e2e-snapshot";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });
const instant = (value: Date | null) => value?.toISOString() ?? null;

const [run] = await sql`
  select max(finished_at) as at from ingest_runs where status in ('ok', 'partial')`;
// Only what can be in the live set: open and published in the widest window.
const since = new Date(run!.at.getTime() - WINDOW_DAYS[0] * 24 * 3600_000);
const rows = await sql`select * from ads where closed_at is null and published_at >= ${since}`;
const skills = await sql`
  select s.* from ad_skills s join ads a on a.id = s.ad_id
  where a.closed_at is null and a.published_at >= ${since}`;
await sql.end();

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const skillsOf = new Map<string, SnapshotSkill[]>();
let droppedSkills = 0;
for (const s of [...skills].sort((a, b) => byId(a.skill_slug, b.skill_slug))) {
  if (holdsContact(s.snippet)) {
    droppedSkills++;
    continue;
  }
  const list = skillsOf.get(s.ad_id) ?? [];
  list.push([s.skill_slug, REQUIREMENTS.indexOf(s.requirement), s.snippet]);
  skillsOf.set(s.ad_id, list);
}

let droppedAds = 0;
const ads: SnapshotAd[] = rows.flatMap((a): SnapshotAd[] => {
  const words = [a.title, a.company, a.city, a.region].filter(Boolean) as string[];
  if (words.some(holdsContact) || a.url.includes("@")) {
    droppedAds++;
    return [];
  }
  return [
    [
      a.id,
      a.source,
      a.board,
      a.title,
      a.company,
      a.city,
      a.region,
      a.country,
      a.workplace,
      a.language,
      a.url,
      instant(a.published_at),
      instant(a.first_seen_at)!,
      instant(a.last_seen_at)!,
      a.text_hash?.slice(0, 16) ?? null,
      skillsOf.get(a.id) ?? [],
      a.locations,
    ],
  ];
});

// Made-up edge ads: shapes that break layouts. At the old end of the window, so last by date.
const real = ads.find((a) => a[1] === "platsbanken" && a[7])!;
const longNames = [...TAXONOMY].sort(
  (a, b) => b.name.length - a.name.length || byId(a.slug, b.slug),
);
const edge = (
  n: number,
  title: string,
  company: string,
  city: string,
  slugs: readonly { slug: string; name: string }[],
): SnapshotAd => {
  const at = new Date(since.getTime() + n * 3600_000).toISOString();
  return [
    `platsbanken:edge-${n}`,
    "platsbanken",
    real[2],
    title,
    company,
    city,
    null,
    real[7],
    "onsite",
    "en",
    `https://example.invalid/edge-${n}`,
    at,
    at,
    real[13],
    null,
    slugs.map(({ slug, name }, i) => [slug, i % 3, `Test case: made-up evidence for ${name}.`]),
  ];
};
const few = longNames.slice(0, 3);
ads.push(
  edge(
    1,
    "Senior Principal Platform and Infrastructure Reliability Engineer for Distributed Embedded " +
      "Systems, Continuous Delivery, Test Automation and Developer Experience across Europe",
    "Test case Long Title AB",
    "Lund",
    few,
  ),
  edge(
    2,
    "Systemutvecklingsinfrastrukturautomatiseringsspecialistkonsultuppdragsansvarig",
    "Test case Enterprisearkitekturförvaltningsorganisationsutvecklingsaktiebolaget",
    "Göteborg",
    few,
  ),
  edge(
    3,
    "Developer",
    "Test case International Software Engineering and Digital Transformation Consulting " +
      "Solutions Group of Northern Europe AB",
    "Sankt Anna Skärgårdsstad vid Östersjön",
    few,
  ),
  edge(
    4,
    "Full stack developer with many skills",
    "Test case Many Skills AB",
    "Malmö",
    longNames.slice(0, 34),
  ),
  edge(
    5,
    "Engineer for long skill names",
    "Test case Long Skills AB",
    "Uppsala",
    longNames.slice(0, 8),
  ),
);

ads.sort((a, b) => byId(a[0], b[0]));
const body = JSON.stringify({ recordedAt: instant(run!.at), ads });
mkdirSync(dirname(SNAPSHOT_FILE), { recursive: true });
const packed = gzipSync(body, { level: 9 });
writeFileSync(SNAPSHOT_FILE, packed);
console.log(
  `${ads.length} ads (${ads.filter((a) => isEdge(a[0])).length} made up), ` +
    `${ads.reduce((n, a) => n + a[15].length, 0)} skills; dropped ${droppedAds} ads and ` +
    `${droppedSkills} skills for possible contacts; ${(packed.length / 1e6).toFixed(2)} MB`,
);
