/**
 * Records the live ads of DATABASE_URL into e2e/snapshot/ads.json.gz, without anything that could
 * be a contact detail, and adds the made-up edge ads. Run by hand, only to renew the snapshot.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";
import postgres from "postgres";
import { REQUIREMENTS, type AdLocation } from "../src/contract";
import { EXCLUSIONS, isExcluded } from "../src/ingest/exclusions";
import { parsePlaces } from "../src/ingest/geo";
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
// Only what can be in the live set: open and published in the widest window, the copies that are
// merged included. The window's first hour is left to the made-up ads, which so are the oldest.
const since = new Date(run!.at.getTime() - WINDOW_DAYS[0] * 24 * 3600_000);
const from = new Date(since.getTime() + 3600_000);
// An employer who asked to be left out is not recorded, also before the next ingest deletes it.
const rows = (
  await sql`
    select * from ads
    where closed_at is null and published_at >= ${from} and published_at <= ${run!.at}`
).filter(
  (a) =>
    !isExcluded(EXCLUSIONS, {
      id: a.id,
      source: a.source,
      board: a.board,
      company: a.company,
      url: a.url,
    }),
);
const skills = await sql`
  select s.* from ad_skills s join ads a on a.id = s.ad_id
  where a.closed_at is null and a.published_at >= ${from} and a.published_at <= ${run!.at}`;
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
  const places = (a.locations as AdLocation[]).flatMap((p) => [p.city, p.region]);
  const words = [a.title, a.company, a.city, a.region, ...places].filter(Boolean) as string[];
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

// Made-up edge ads: shapes that break layouts and places. In the first hour of the window, so
// inside it and older than every real ad.
const real = ads.find((a) => a[1] === "platsbanken" && a[7])!;
const board = ads.find((a) => a[1] === "greenhouse")![2];
const longNames = [...TAXONOMY].sort(
  (a, b) => b.name.length - a.name.length || byId(a.slug, b.slug),
);
const few = longNames.slice(0, 3);

interface Edge {
  id: string;
  /** Minutes after the window opens. */
  minute: number;
  source?: "platsbanken" | "greenhouse";
  title: string;
  company: string;
  /** As a board would write it; empty for an ad that states no place. */
  place?: string;
  city?: string;
  workplace?: string;
  language?: string;
  skills?: readonly { slug: string; name: string }[];
}

function edge({ id, minute, source = "greenhouse", skills = few, ...ad }: Edge): SnapshotAd {
  const at = new Date(since.getTime() + minute * 60_000).toISOString();
  const locations = ad.city
    ? [{ city: ad.city, region: null, country: "SE", area: "europe" as const }]
    : parsePlaces(ad.place ?? "");
  const [main] = locations;
  return [
    `${source}:edge-${id}`,
    source,
    source === "platsbanken" ? real[2] : board,
    ad.title,
    ad.company,
    main?.city ?? null,
    main?.region ?? null,
    main?.country ?? null,
    ad.workplace ?? "onsite",
    ad.language ?? "en",
    `https://example.invalid/edge-${id}`,
    at,
    at,
    real[13],
    null,
    skills.map(({ slug, name }, i) => [slug, i % 3, `Test case: made-up evidence for ${name}.`]),
    locations,
  ];
}

ads.push(
  edge({
    id: "1",
    minute: 1,
    source: "platsbanken",
    title:
      "Senior Principal Platform and Infrastructure Reliability Engineer for Distributed " +
      "Embedded Systems, Continuous Delivery, Test Automation and Developer Experience across Europe",
    company: "Test case Long Title AB",
    city: "Lund",
  }),
  edge({
    id: "2",
    minute: 2,
    source: "platsbanken",
    title: "Systemutvecklingsinfrastrukturautomatiseringsspecialistkonsultuppdragsansvarig",
    company: "Test case Enterprisearkitekturförvaltningsorganisationsutvecklingsaktiebolaget",
    city: "Göteborg",
  }),
  edge({
    id: "3",
    minute: 3,
    source: "platsbanken",
    title: "Developer",
    company:
      "Test case International Software Engineering and Digital Transformation Consulting " +
      "Solutions Group of Northern Europe AB",
    city: "Sankt Anna Skärgårdsstad vid Östersjön",
  }),
  edge({
    id: "4",
    minute: 4,
    source: "platsbanken",
    title: "Full stack developer with many skills",
    company: "Test case Many Skills AB",
    city: "Malmö",
    skills: longNames.slice(0, 34),
  }),
  edge({
    id: "5",
    minute: 5,
    source: "platsbanken",
    title: "Engineer for long skill names",
    company: "Test case Long Skills AB",
    city: "Uppsala",
    skills: longNames.slice(0, 8),
  }),
  // One opening in nine places: nine postings that the live set merges. The newest stands for all.
  ...[
    "Stockholm, Sweden",
    "Oslo, Norway",
    "Copenhagen, Denmark",
    "Berlin, Germany",
    "London, United Kingdom",
    "New York, NY",
    "Toronto, Canada",
    "Singapore",
    "Sydney, Australia",
  ].map((place, i) =>
    edge({
      id: i ? `6-${i + 1}` : "6",
      minute: i ? 10 + i : 20,
      title: "Test case engineer in nine places",
      company: "Test case Nine Places Ltd",
      place,
    }),
  ),
  edge({
    id: "7",
    minute: 21,
    title: "Test case developer with no stated place",
    company: "Test case No Place Ltd",
  }),
  edge({
    id: "8",
    minute: 22,
    title: "Test case ソフトウェアエンジニア（テスト用の架空の求人）",
    company: "Test case 株式会社",
    place: "Tokyo, Japan",
    language: "ja",
  }),
  edge({
    id: "9",
    minute: 23,
    title: "Test case remote engineer in an area with no country",
    company: "Test case Remote Area Ltd",
    place: "Remote, APAC",
    workplace: "remote",
  }),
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
