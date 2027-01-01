import type { z } from "zod";
import { normalizedAdSchema, type NormalizedAd, type SourceFetchResult } from "../contract";
import { areaOfCountry } from "../lib/regions";
import { saysRemote } from "./geo";
import { detectLanguage } from "./language";
import { redactContacts, scrubTitle } from "./scrub";

export { detectLanguage };

export type Draft = Omit<NormalizedAd, "language" | "locations"> & {
  language?: string | null;
  /** Left out: one place made of `city`, `region` and `country`, or none. */
  locations?: NormalizedAd["locations"];
  /** The source's location strings, as written. */
  said?: readonly (string | null | undefined)[];
};

/**
 * The source's language, else the detected one. "en" is also what a board says when nobody chose,
 * so a text that is clearly in another language wins over it.
 */
function languageOf(stated: string | null | undefined, text: string, title: string): string | null {
  const found = detectLanguage(text, title);
  if (!stated) return found;
  return stated === "en" && found ? found : stated;
}

/** The fields of a draft that come from its places: the first one, and all of them. */
export function at(locations: NormalizedAd["locations"]) {
  const { city = null, region = null, country = null } = locations[0] ?? {};
  return { city, region, country, locations };
}

const clean = (value: string | null): string | null =>
  value === null ? null : redactContacts(value.replace(/\s+/g, " ").trim()) || null;

function onePlace({ city, region, country }: Draft): NormalizedAd["locations"] {
  if (!city && !region && !country) return [];
  return [{ city, region, country, area: areaOfCountry(country) }];
}

/** The id of an item that could not be read, where it still says which ad it is. */
export function readableId(item: unknown): string | undefined {
  const id = (item as { id?: unknown } | null | undefined)?.id;
  if (typeof id === "string" && id) return id;
  return Number.isInteger(id) ? String(id) : undefined;
}

/** What could not be read: the ids of those that say which ad they are, and the rest counted. */
export interface Faults {
  ids: string[];
  unreadable: number;
}

/** Reads a board's items one by one, so that a bad one does not lose the board. */
export function draftsOf<T>(
  items: readonly unknown[],
  schema: z.ZodType<T>,
  toDraft: (job: T) => Draft | null,
) {
  const drafts: Draft[] = [];
  const faults: Faults = { ids: [], unreadable: 0 };
  for (const item of items) {
    try {
      const draft = toDraft(schema.parse(item));
      if (draft) drafts.push(draft);
    } catch {
      const id = readableId(item);
      if (id) faults.ids.push(id);
      else faults.unreadable++;
    }
  }
  return { drafts, faults };
}

/**
 * Collects valid, scrubbed, de-duplicated ads. An invalid ad is reported by its id; only one
 * without an id makes the fetch incomplete.
 */
export function toResult(
  head: Pick<SourceFetchResult, "source" | "board" | "apiTotal" | "fetched" | "complete">,
  drafts: readonly Draft[],
  faults: Faults = { ids: [], unreadable: 0 },
): SourceFetchResult & { invalid: number; invalidIds: string[] } {
  const ads = new Map<string, NormalizedAd>();
  const bad = new Set(faults.ids);
  let unreadable = faults.unreadable;
  for (const draft of drafts) {
    const parsed = normalizedAdSchema.safeParse({
      ...draft,
      // Remote written plainly in the title or the location wins over the source's own field.
      workplace: [draft.title, ...(draft.said ?? [])].some((v) => v && saysRemote(v))
        ? "remote"
        : draft.workplace,
      title: scrubTitle(draft.title),
      company: clean(draft.company),
      city: clean(draft.city),
      region: clean(draft.region),
      language: languageOf(draft.language, draft.text, draft.title),
      locations: (draft.locations ?? onePlace(draft)).map((place) => ({
        ...place,
        city: clean(place.city),
        region: clean(place.region),
      })),
    });
    if (parsed.success) ads.set(parsed.data.externalId, parsed.data);
    else if (draft.externalId) bad.add(draft.externalId);
    else unreadable++;
  }
  return {
    ...head,
    ads: [...ads.values()],
    complete: head.complete && unreadable === 0,
    invalid: bad.size + unreadable,
    invalidIds: [...bad],
  };
}
