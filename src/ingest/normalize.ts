import { normalizedAdSchema, type NormalizedAd, type SourceFetchResult } from "../contract";
import { areaOfCountry } from "../lib/regions";
import { redactContacts, scrubTitle } from "./scrub";

export type Draft = Omit<NormalizedAd, "language" | "locations"> & {
  language?: string | null;
  /** Left out: one place made of `city`, `region` and `country`, or none. */
  locations?: NormalizedAd["locations"];
};

const SWEDISH = /(?<![\p{L}])(?:och|att|för|med|som|på|är|du|vi|av|till)(?![\p{L}])/giu;
const ENGLISH = /(?<![\p{L}])(?:the|and|to|of|with|you|we|for|is|are|our)(?![\p{L}])/giu;

/** Swedish or English by function words; null when neither is clear. */
export function detectLanguage(text: string): "sv" | "en" | null {
  const sample = text.slice(0, 4000);
  const sv = sample.match(SWEDISH)?.length ?? 0;
  const en = sample.match(ENGLISH)?.length ?? 0;
  if (Math.max(sv, en) < 3) return null;
  return sv > en ? "sv" : "en";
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
      title: scrubTitle(draft.title),
      company: clean(draft.company),
      city: clean(draft.city),
      region: clean(draft.region),
      language: draft.language ?? detectLanguage(draft.text),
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
