/** JobTech Jobsearch: every ad in the Data/IT occupation field, split into date windows. */
import { z } from "zod";
import { PLATSBANKEN_BOARD } from "../contract";
import { areaOfCountry } from "../lib/regions";
import { countryByName } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { at, toResult, type Draft } from "./normalize";
import { isOfficeJob } from "./roles";
import { isPersonName, SOLE_TRADER } from "./sole-trader";

export const PLATSBANKEN_URL = "https://jobsearch.api.jobtechdev.se/search";
export const OCCUPATION_FIELD = "apaJ_2ja_LuF";
const PAGE = 100;
/** Pages overlap, so that a removal during paging cannot make an ad slip between two of them. */
const STEP = PAGE - 10;
/** A window this large could not be read in full: the API stops at offset 2000. */
export const WINDOW_LIMIT = 2000;
const EARLIEST = Date.UTC(2000, 0, 1);
const WINDOW_ATTEMPTS = 3;

const label = z.object({ label: z.string().nullish() }).nullish();
const hitSchema = z.object({
  id: z.string(),
  headline: z.string().nullish(),
  webpage_url: z.string().nullish(),
  publication_date: z.string().nullish(),
  removed: z.boolean().nullish(),
  description: z
    .object({ text: z.string().nullish(), text_formatted: z.string().nullish() })
    .nullish(),
  employer: z.object({ name: z.string().nullish(), workplace: z.string().nullish() }).nullish(),
  workplace_address: z
    .object({
      municipality: z.string().nullish(),
      region: z.string().nullish(),
      country: z.string().nullish(),
    })
    .nullish(),
  workplace_model: label,
});
export type PlatsbankenHit = z.infer<typeof hitSchema>;

const pageSchema = z.object({
  total: z.object({ value: z.number().int().nonnegative() }),
  hits: z.array(hitSchema),
});

/** Bounds are inclusive, whole seconds; undefined leaves that side open. */
export interface Window {
  from?: number;
  to?: number;
}

/** The API reads and writes Swedish local time without a zone; UTC arithmetic keeps its digits. */
const local = (ms: number) => new Date(ms).toISOString().slice(0, 19);

export function searchUrl({ from, to }: Window, offset: number, limit = PAGE): string {
  const query = new URLSearchParams({
    "occupation-field": OCCUPATION_FIELD,
    limit: String(limit),
    offset: String(offset),
    // Oldest first: ads published during the fetch are appended and shift nothing.
    sort: "pubdate-asc",
  });
  if (from !== undefined) query.set("published-after", local(from));
  if (to !== undefined) query.set("published-before", local(to));
  return `${PLATSBANKEN_URL}?${query}`;
}

async function page(http: FetchJson, window: Window, offset: number, limit?: number) {
  return pageSchema.parse(await http(searchUrl(window, offset, limit)));
}

/**
 * Reads one window, halving it while it holds `limit` ads or more. Returns false when some ads
 * could not be read, so that the caller closes nothing.
 */
async function readWindow(
  http: FetchJson,
  window: Window,
  into: Map<string, PlatsbankenHit>,
  now: number,
  limit: number,
): Promise<boolean> {
  const first = await page(http, window, 0);
  if (first.total.value >= limit) {
    const low = window.from ?? EARLIEST;
    // Publication dates are local time, up to two hours ahead of UTC.
    const high = window.to ?? Math.floor(now / 1000) * 1000 + 48 * 3600_000;
    if (high - low < 1000) return false;
    const middle = Math.floor((low + high) / 2000) * 1000;
    const older = await readWindow(http, { from: window.from, to: middle }, into, now, limit);
    const newer = await readWindow(http, { from: middle + 1000, to: window.to }, into, now, limit);
    return older && newer;
  }
  // Read again while the window holds more ads than have been seen.
  const seen = new Set<string>();
  let current = first;
  for (let attempt = 1; attempt <= WINDOW_ATTEMPTS; attempt++) {
    for (let offset = 0; ; offset += STEP) {
      if (offset > 0) current = await page(http, window, offset);
      for (const hit of current.hits) {
        seen.add(hit.id);
        into.set(hit.id, hit);
      }
      if (current.hits.length === 0 || offset + PAGE >= current.total.value) break;
    }
    if (seen.size >= current.total.value) return true;
    current = await page(http, window, 0);
  }
  return false;
}

/** `2026-12-28T14:17:35` in Europe/Stockholm as a UTC instant. */
export function stockholmToInstant(value: string): string | null {
  const naive = Date.parse(`${value}Z`);
  if (Number.isNaN(naive)) return null;
  const offsetAt = (instant: number) => {
    const wall = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Stockholm",
      dateStyle: "short",
      timeStyle: "medium",
    }).format(instant);
    return Date.parse(`${wall.replace(" ", "T")}Z`) - instant;
  };
  return new Date(naive - offsetAt(naive - offsetAt(naive))).toISOString();
}

function workplaceOf(value: string | null | undefined): Draft["workplace"] {
  if (/distans/i.test(value ?? "")) return "remote";
  if (/hybrid/i.test(value ?? "")) return "hybrid";
  return /plats/i.test(value ?? "") ? "onsite" : "unknown";
}

function toDraft(hit: PlatsbankenHit): Draft {
  const address = hit.workplace_address;
  const formatted = hit.description?.text_formatted;
  const city = address?.municipality || null;
  const region = address?.region || null;
  // A Swedish municipality says Sweden; other countries are named in Swedish.
  const country =
    countryByName(address?.country) ?? (address?.country || !(city || region) ? null : "SE");
  const places =
    city || region || country ? [{ city, region, country, area: areaOfCountry(country) }] : [];
  const employer = hit.employer?.name || hit.employer?.workplace || "Employer not stated";
  return {
    source: "platsbanken",
    externalId: hit.id,
    board: PLATSBANKEN_BOARD,
    title: hit.headline ?? "",
    company: isPersonName(employer) ? SOLE_TRADER : employer,
    ...at(places),
    workplace: workplaceOf(hit.workplace_model?.label),
    url: hit.webpage_url || `https://arbetsformedlingen.se/platsbanken/annonser/${hit.id}`,
    publishedAt: hit.publication_date ? stockholmToInstant(hit.publication_date) : null,
    text: (formatted ? htmlToText(formatted) : "") || (hit.description?.text ?? ""),
  };
}

export async function fetchPlatsbanken(
  http: FetchJson,
  { now = Date.now(), windowLimit = WINDOW_LIMIT } = {},
) {
  const hits = new Map<string, PlatsbankenHit>();
  const complete = await readWindow(http, {}, hits, now, windowLimit);
  // Asked last, so that it is comparable with what has just been read.
  const { total } = await page(http, {}, 0, 0);
  const live = [...hits.values()].filter((hit) => !hit.removed);
  return toResult(
    {
      source: "platsbanken",
      board: PLATSBANKEN_BOARD,
      apiTotal: total.value,
      fetched: hits.size,
      complete,
    },
    live.filter((hit) => !isOfficeJob(hit.headline ?? "")).map(toDraft),
  );
}
