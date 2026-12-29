/** One job as the pages use it, from the server queries or from GraphQL. */
import type { Requirement, Source, Workplace } from "@/contract";
import { useFragment as unmask, type FragmentType } from "@/graphql/generated/fragment-masking";
import { JobCardFields } from "@/graphql/operations";
import { scoreAd } from "@/lib/match";

export type JobRowSkill = { slug: string; name: string; requirement: Requirement };

export type JobRow = {
  id: string;
  source: Source;
  title: string;
  company: string;
  city: string | null;
  country: string | null;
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

/** `full` counts the ads of which you have every skill they name. */
export type Counts = { all: number; over: number; short: number; full: number };

/** GraphQL enum names are the upper case of the database values. */
export function fromGraphQL(node: FragmentType<typeof JobCardFields>): JobRow {
  const job = unmask(JobCardFields, node);
  return {
    id: job.id,
    source: job.source.toLowerCase() as Source,
    title: job.title,
    company: job.company,
    city: job.city ?? null,
    country: job.country ?? null,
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

/** What an ad says of a skill, in English beside its name: the quote may be in Swedish. */
export const REQUIREMENT_WORDS: Record<Requirement, string> = {
  required: "Required",
  unknown: "Named, not marked",
  preferred: "Preferred",
};

const regions = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  try {
    return regions.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** "Stockholm, Sweden · Hybrid"; unknown parts are left out. */
export function placeOf(job: Pick<JobRow, "city" | "country" | "workplace">): string {
  const where = [job.city, job.country ? countryName(job.country) : null].filter(Boolean);
  return [where.join(", "), job.workplace === "unknown" ? "" : WORKPLACE_NAMES[job.workplace]]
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
  return name ? `Quoted from the ad, in ${name}.` : "Quoted from the ad.";
}

const dates = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const formatDate = (iso: string) => dates.format(new Date(iso));

export const jobPath = (id: string) => `/jobs/${encodeURIComponent(id)}`;
