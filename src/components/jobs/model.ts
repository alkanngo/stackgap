/** One job as the pages use it, from the server queries or from GraphQL. */
import type { Area, Region, Requirement, Source, Workplace } from "@/contract";
import { areaOfCountry, REGION_NAMES } from "@/lib/regions";
import { useFragment as unmask, type FragmentType } from "@/graphql/generated/fragment-masking";
import { JobCardFields } from "@/graphql/operations";
import { scoreAd } from "@/lib/match";

export type JobRowSkill = { slug: string; name: string; requirement: Requirement };

/** One place of an ad and the posting that names it. */
export type JobPlace = {
  city: string | null;
  region: string | null;
  country: string | null;
  area: Area | null;
  url: string;
};

export type JobRow = {
  id: string;
  source: Source;
  title: string;
  company: string;
  /** Every place, the main one first; empty when none is stated. */
  locations: JobPlace[];
  language: string | null;
  workplace: Workplace;
  url: string;
  publishedAt: string | null;
  closedAt: string | null;
  skills: JobRowSkill[];
};

export type JobsPage = {
  jobs: JobRow[];
  total: number;
  endCursor: string | null;
  hasNextPage: boolean;
};

/** `thin` counts the matches that name too few skills to stand with the others. */
export type Counts = { all: number; over: number; short: number; thin: number };

/** GraphQL enum names are the upper case of the database values. */
export function fromGraphQL(node: FragmentType<typeof JobCardFields>): JobRow {
  const job = unmask(JobCardFields, node);
  return {
    id: job.id,
    source: job.source.toLowerCase() as Source,
    title: job.title,
    company: job.company,
    locations: job.locations.map((l) => ({
      city: l.city ?? null,
      region: l.region ?? null,
      country: l.country ?? null,
      area: (l.area?.toLowerCase().replace("_", "-") ?? null) as Area | null,
      url: l.url,
    })),
    language: job.language ?? null,
    workplace: job.workplace.toLowerCase() as Workplace,
    url: job.url,
    publishedAt: job.publishedAt ?? null,
    closedAt: job.closedAt ?? null,
    skills: job.skills.map((s) => ({
      slug: s.slug,
      name: s.name,
      requirement: s.requirement.toLowerCase() as Requirement,
    })),
  };
}

/** Same employer, title and skills: often one text posted for several places. */
function sameAs(job: JobRow): string {
  const skills = job.skills.map((s) => `${s.slug}:${s.requirement}`).sort();
  return JSON.stringify([job.company, job.title, skills]);
}

/**
 * Neighbours in the list that are the same job, to be shown as one row with several openings. Every
 * ad stays, so counts and pages are exactly what the server says; a run that crosses two pages is
 * joined as soon as the second is read.
 */
export function openingsOf(jobs: readonly JobRow[]): JobRow[][] {
  const rows: JobRow[][] = [];
  let last: string | undefined;
  for (const job of jobs) {
    const key = sameAs(job);
    if (key === last) rows.at(-1)!.push(job);
    else rows.push([job]);
    last = key;
  }
  return rows;
}

/** The ads that look like one higher up in the list, not next to it. */
export function copiesIn(jobs: readonly JobRow[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const copies = new Set<string>();
  for (const job of jobs) {
    const key = sameAs(job);
    if (seen.has(key)) copies.add(job.id);
    else seen.add(key);
  }
  return copies;
}

/** The match of one ad in whole percent, rounded down like the `job.match` query. */
export function matchOf(skills: readonly JobRowSkill[], mine: ReadonlySet<string>) {
  const result = scoreAd(skills, mine);
  return {
    ...result,
    percent: result.scored ? Math.floor((100 * result.have) / result.total) : null,
  };
}

export const SOURCE_NAMES: Record<Source, string> = {
  platsbanken: "Platsbanken",
  greenhouse: "Greenhouse",
  ashby: "Ashby",
  lever: "Lever",
};

export const WORKPLACE_NAMES: Record<Workplace, string> = {
  onsite: "On site",
  hybrid: "Hybrid",
  remote: "Remote",
  unknown: "Workplace not stated",
};

/** The word a skill's name carries where it weighs less than the rest: only the exception is said. */
export const REQUIREMENT_MARK: Record<Requirement, string> = {
  required: "",
  unknown: "",
  preferred: "nice to have",
};

/** "Excel (nice to have)"; the space holds, so that the word never stands alone on a line. */
export function skillLabel(skill: Pick<JobRowSkill, "name" | "requirement">): string {
  const mark = REQUIREMENT_MARK[skill.requirement];
  return mark ? `${skill.name}\u00a0(${mark.replaceAll(" ", "\u00a0")})` : skill.name;
}

const regions = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  try {
    return regions.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export const NOT_STATED = "Location not stated";

const areaName = (area: Area) => (area === "elsewhere" ? "Elsewhere" : REGION_NAMES[area]);

/** The shortest name of one place: its city, else its state, country or part of the world. */
export function shortPlace(place: Omit<JobPlace, "url">): string {
  return (
    place.city ??
    place.region ??
    (place.country ? countryName(place.country) : null) ??
    (place.area ? areaName(place.area) : NOT_STATED)
  );
}

/** One place in full: "Stockholm, Sweden". */
export function fullPlace(place: Omit<JobPlace, "url">): string {
  const where = [
    place.city,
    place.city ? null : place.region,
    place.country ? countryName(place.country) : null,
  ].filter(Boolean);
  return where.length ? where.join(", ") : shortPlace(place);
}

/** Whether a place lies in the chosen region; Worldwide and Remote single none out. */
function liesIn(place: Omit<JobPlace, "url">, region: Region): boolean {
  if (region === "sweden") return place.country === "SE";
  return (place.area ?? areaOfCountry(place.country)) === region;
}

/** Whether the country filter has a place in the region: every one, for Worldwide and Remote. */
export function countryLiesIn(code: string, region: Region): boolean {
  if (region === "worldwide" || region === "remote") return true;
  if (region === "sweden") return code === "SE";
  return areaOfCountry(code) === region;
}

/** How many places a row names before it counts the rest. */
const PLACES_NAMED = 2;

/**
 * "Stockholm, Sweden · Hybrid", or for several places "Berlin, London +3 more", those of the
 * chosen region first. An ad with no stated place says so.
 */
export function placeOf(
  job: Pick<JobRow, "locations" | "workplace">,
  region: Region = "worldwide",
): string {
  const places = [...job.locations].sort(
    (a, b) => Number(liesIn(b, region)) - Number(liesIn(a, region)),
  );
  const names = [...new Set(places.map(shortPlace))];
  const rest = names.length - PLACES_NAMED;
  const where =
    names.length === 0
      ? NOT_STATED
      : names.length === 1
        ? fullPlace(places[0]!)
        : names.slice(0, PLACES_NAMED).join(", ") + (rest > 0 ? ` +${rest} more` : "");
  return [where, job.workplace === "unknown" ? "" : WORKPLACE_NAMES[job.workplace]]
    .filter(Boolean)
    .join(" · ");
}

const languages = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** Says whose words the evidence is. A language that is not known is not guessed. */
export function quotedFrom(language: string | null): string {
  let name: string | undefined;
  try {
    name = language ? languages.of(language) : undefined;
  } catch {
    name = undefined;
  }
  return name ? `Quoted from the ad, in ${name}` : "Quoted from the ad";
}

const dates = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const formatDate = (iso: string) => dates.format(new Date(iso));

export const jobPath = (id: string) => `/jobs/${encodeURIComponent(id)}`;
