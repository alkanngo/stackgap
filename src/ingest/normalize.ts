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

/** Collects valid, scrubbed, de-duplicated ads; anything invalid makes the fetch incomplete. */
export function toResult(
  head: Pick<SourceFetchResult, "source" | "board" | "apiTotal" | "fetched" | "complete">,
  drafts: readonly Draft[],
): SourceFetchResult & { invalid: number } {
  const ads = new Map<string, NormalizedAd>();
  let invalid = 0;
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
    else invalid++;
  }
  return { ...head, ads: [...ads.values()], complete: head.complete && invalid === 0, invalid };
}
