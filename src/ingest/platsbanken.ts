/**
 * JobTech JobStream: the ads of the Data/IT occupation field. A first load reads the snapshot of
 * every open ad and then the stream since just before it began. Every later run reads the stream
 * since the last successful run. Nothing here uses the search API.
 */
import { z } from "zod";
import { PLATSBANKEN_BOARD } from "../contract";
import { areaOfCountry } from "../lib/regions";
import { countryByName } from "./geo";
import { htmlToText } from "./html";
import type { OpenStream } from "./http";
import { arrayItems } from "./json-array";
import { at, readableId, toResult, type Draft } from "./normalize";
import { isOfficeJob } from "./roles";
import { isPersonName, SOLE_TRADER } from "./sole-trader";

const API = "https://jobstream.api.jobtechdev.se/v2";
export const SNAPSHOT_URL = `${API}/snapshot`;
export const OCCUPATION_FIELD = "apaJ_2ja_LuF";
/**
 * Occupations whose own field is another one, but which the taxonomy places in Data/IT as well.
 * The stream's field filter follows the taxonomy; the snapshot must be filtered by the same rule.
 */
export const FIELD_OCCUPATIONS: readonly string[] = [
  "2iBk_N8d_Gm4", // Forskarassistent
  "GYXR_NwX_T3U", // Säkerhetsingenjör
  "X9jv_K2b_m48", // Manager
  "F1De_SS2_Qgt", // Servicetekniker, data
  "J7aL_Ugk_bkU", // Affärsarkitekt
];

/** Read again a little before the last run: late writes and clocks that differ. */
export const OVERLAP_MS = 10 * 60_000;
/** An ad is open for six months at most, so this reaches past the oldest open one. */
export const WHOLE_SET_MS = 210 * 24 * 3600_000;

const concept = z.object({ concept_id: z.string().nullish() });
const concepts = z.union([concept, z.array(concept)]).nullish();
const idSchema = z.union([z.string().min(1), z.number().int()]).transform(String);
const removalSchema = z.object({ id: idSchema, removed: z.literal(true) });
const hitSchema = z.object({
  id: idSchema,
  headline: z.string(),
  webpage_url: z.string().nullish(),
  publication_date: z.string().nullish(),
  removed: z.literal(false).nullish(),
  occupation: concepts,
  occupation_field: concepts,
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
  /** JobStream leaves it empty on every ad, so the workplace is mostly unknown. */
  workplace_model: z.object({ label: z.string().nullish() }).nullish(),
});
export type PlatsbankenHit = z.infer<typeof hitSchema>;
const eventSchema = z.union([removalSchema, hitSchema]);
type Event = z.infer<typeof eventSchema>;

const ids = (value: z.infer<typeof concepts>) => [value ?? []].flat().map((c) => c.concept_id);

export const inField = (hit: Pick<PlatsbankenHit, "occupation" | "occupation_field">) =>
  ids(hit.occupation_field).includes(OCCUPATION_FIELD) ||
  ids(hit.occupation).some((id) => FIELD_OCCUPATIONS.includes(id ?? ""));

/** The API reads and writes Swedish local time without a zone. */
export function localTime(instant: number): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "medium",
  })
    .format(instant)
    .replace(" ", "T");
}

export const streamUrl = (since: number) =>
  `${API}/stream?${new URLSearchParams({
    "updated-after": localTime(since),
    "occupation-concept-id": OCCUPATION_FIELD,
  })}`;

/** `2026-12-28T14:17:35` in Europe/Stockholm as a UTC instant. */
export function stockholmToInstant(value: string): string | null {
  const naive = Date.parse(`${value}Z`);
  if (Number.isNaN(naive)) return null;
  const offsetAt = (instant: number) => Date.parse(`${localTime(instant)}Z`) - instant;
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
    title: hit.headline,
    company: isPersonName(employer) ? SOLE_TRADER : employer,
    ...at(places),
    workplace: workplaceOf(hit.workplace_model?.label),
    url: hit.webpage_url || `https://arbetsformedlingen.se/platsbanken/annonser/${hit.id}`,
    publishedAt: hit.publication_date ? stockholmToInstant(hit.publication_date) : null,
    text: (formatted ? htmlToText(formatted) : "") || (hit.description?.text ?? ""),
  };
}

/** The open ads of the field and the ids that are gone, as read so far. */
interface Read {
  open: Map<string, PlatsbankenHit>;
  /** Ids of events that could not be read. */
  bad: Set<string>;
  gone: Set<string>;
  fetched: number;
}

const empty = (): Read => ({ open: new Map(), bad: new Set(), gone: new Set(), fetched: 0 });

/** An event without an id: nothing can be said about which ad it is, so the run fails. */
class UnreadableAd extends Error {
  constructor() {
    super("an ad without a readable id: nothing stored");
  }
}

/** A malformed event with an id is counted and skipped: its ad is neither stored nor closed. */
function take(into: Read, raw: unknown) {
  const parsed = eventSchema.safeParse(raw);
  if (parsed.success) return apply(into, parsed.data);
  const id = readableId(raw);
  if (!id) throw new UnreadableAd();
  into.fetched++;
  into.bad.add(id);
  into.open.delete(id);
  into.gone.delete(id);
}

/** A later state of an ad replaces an earlier one, also an ad published again after removal. */
function apply(read: Read, event: Event) {
  read.fetched++;
  read.bad.delete(event.id);
  if (!event.removed && inField(event) && !isOfficeJob(event.headline)) {
    read.open.set(event.id, event);
    read.gone.delete(event.id);
  } else {
    read.open.delete(event.id);
    read.gone.add(event.id);
  }
}

/** Throws unless the body arrives whole. */
async function readStream(open: OpenStream, since: number, into: Read) {
  for await (const item of arrayItems(await open(streamUrl(since)))) {
    take(into, JSON.parse(item));
  }
}

/** The snapshot holds every field's ads; only the text of likely ones is parsed. */
async function readSnapshot(open: OpenStream, into: Read) {
  const marks = [OCCUPATION_FIELD, ...FIELD_OCCUPATIONS];
  for await (const item of arrayItems(await open(SNAPSHOT_URL))) {
    if (!marks.some((mark) => item.includes(mark))) continue;
    const raw: unknown = JSON.parse(item);
    const parsed = eventSchema.safeParse(raw);
    // The stream says what is gone; the snapshot is only asked for the open ads of the field.
    if (parsed.success && (parsed.data.removed || !inField(parsed.data))) continue;
    take(into, raw);
  }
}

export interface PlatsbankenOptions {
  /** The start of the last successful run. Without it, a first load is made. */
  since?: number;
  now?: number;
}

export async function fetchPlatsbanken(
  open: OpenStream,
  { since, now = Date.now() }: PlatsbankenOptions = {},
) {
  let read = empty();
  let note: string | undefined;
  if (since !== undefined) {
    await readStream(open, since - OVERLAP_MS, read);
  } else {
    try {
      await readSnapshot(open, read);
    } catch (error) {
      if (error instanceof UnreadableAd) throw error;
      // Cut or refused: the stream from before the oldest open ad holds the whole set.
      const why = error instanceof Error ? error.message.slice(0, 80) : "unknown";
      note = `snapshot not read (${why}); the whole set came from the stream`;
      read = empty();
    }
    // One stream request, as the rate limit asks: since the snapshot began, or all of it.
    await readStream(open, now - (note ? WHOLE_SET_MS : OVERLAP_MS), read);
  }
  const result = toResult(
    {
      source: "platsbanken",
      board: PLATSBANKEN_BOARD,
      apiTotal: null,
      fetched: read.fetched,
      complete: true,
    },
    [...read.open.values()].map(toDraft),
    { ids: [...read.bad], unreadable: 0 },
  );
  const mode: "full" | "stream" = since === undefined ? "full" : "stream";
  return { ...result, mode, removed: [...read.gone], note };
}
