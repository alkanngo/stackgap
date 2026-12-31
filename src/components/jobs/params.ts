/**
 * The filters of /jobs live in the address. The same names are used by the plain
 * GET form, so the page works without JavaScript. The "asks for" filter is
 * `asks`, not `skills`: `?skills=` is the visitor's own stack everywhere. `region`
 * is the site's (SPEC 11.3): not a filter of the list, and kept when filters are cleared.
 */
import { SOURCES, WORKPLACES, type Region, type Source, type Workplace } from "@/contract";
import { parseRegion } from "@/lib/regions";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";

export const MIN_MATCH_STEPS = [30, 50, 70, 90, 100] as const;

export type JobsParams = {
  view: "all" | "saved";
  region: Region;
  q: string;
  source: Source | null;
  workplace: Workplace | null;
  country: string | null;
  asks: string[];
  min: number | null;
  over: boolean;
  sort: "match" | "newest";
};

export const NO_FILTERS: JobsParams = {
  view: "all",
  region: "worldwide",
  q: "",
  source: null,
  workplace: null,
  country: null,
  asks: [],
  min: null,
  over: false,
  sort: "match",
};

type Raw = URLSearchParams | Record<string, string | string[] | undefined>;

function all(raw: Raw, key: string): string[] {
  if (raw instanceof URLSearchParams) return raw.getAll(key);
  const value = raw[key];
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

const oneOf = <T extends string>(allowed: readonly T[], value: string | undefined) =>
  allowed.find((a) => a === value) ?? null;

/** Anything unknown is ignored rather than failing: a hand-edited address still lists jobs. */
export function parseParams(raw: Raw): JobsParams {
  const first = (key: string) => all(raw, key)[0]?.trim();
  const country = first("country")?.toUpperCase();
  const min = Number(first("min"));
  const asks = all(raw, "asks")
    .flatMap((v) => v.split(","))
    .filter((slug) => SKILLS_BY_SLUG.has(slug));
  return {
    view: first("view") === "saved" ? "saved" : "all",
    region: parseRegion(first("region")),
    q: (first("q") ?? "").slice(0, 100),
    source: oneOf(SOURCES, first("source")),
    workplace: oneOf(WORKPLACES, first("workplace")),
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    asks: [...new Set(asks)],
    min: Number.isInteger(min) && min > 0 && min <= 100 ? min : null,
    over: first("over") === "1",
    sort: first("sort") === "newest" ? "newest" : "match",
  };
}

/** The shortest address for these filters; defaults are left out. */
export function toSearch(p: JobsParams): string {
  const out = new URLSearchParams();
  if (p.view === "saved") out.set("view", "saved");
  if (p.region !== "worldwide") out.set("region", p.region);
  if (p.q) out.set("q", p.q);
  if (p.source) out.set("source", p.source);
  if (p.workplace) out.set("workplace", p.workplace);
  if (p.country) out.set("country", p.country);
  if (p.asks.length) out.set("asks", p.asks.join(","));
  if (p.min !== null) out.set("min", String(p.min));
  if (p.over) out.set("over", "1");
  if (p.sort !== "match") out.set("sort", p.sort);
  const text = out.toString().replaceAll("%2C", ",");
  return text ? `?${text}` : "";
}

export const jobsHref = (p: JobsParams) => `/jobs${toSearch(p)}`;

/** How many filters narrow the list (sorting does not). */
export function activeFilters(p: JobsParams): number {
  return [p.q, p.source, p.workplace, p.country, p.min, p.over || null]
    .map((v) => (v ? 1 : 0))
    .reduce<number>((a, b) => a + b, p.asks.length);
}

/** Whether the order or the set of the list depends on the visitor's skills. */
export const dependsOnSkills = (p: JobsParams) => p.sort === "match" || p.min !== null || p.over;

/**
 * `jobs.count` parameters and the GraphQL filter share these names. The region is left out for
 * Worldwide.
 */
export function toFilter(p: JobsParams) {
  return {
    ...(p.region !== "worldwide" && { region: p.region }),
    q: p.q.trim() || null,
    sources: p.source ? [p.source] : null,
    workplace: p.workplace ? [p.workplace] : null,
    country: p.country,
    skills: p.asks.length ? p.asks : null,
    minMatch: p.min,
    over: p.over ? true : null,
  };
}
