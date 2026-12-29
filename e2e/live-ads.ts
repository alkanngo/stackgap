/**
 * Every live ad, from the payload that the front page reads in one request. A test that needs an
 * ad of some kind looks through all of them, so that it does not hang on what is newest today.
 */
import type { APIRequestContext } from "@playwright/test";

export interface LiveAd {
  id: string;
  title: string;
  company: string;
  /** Slug and weight of each skill. */
  skills: string[];
}

export async function liveAds(request: APIRequestContext): Promise<LiveAd[]> {
  const payload = await (await request.get("/api/field")).json();
  return (payload.ids as string[]).map((id, ad) => ({
    id,
    title: payload.titles[ad],
    company: payload.companies[ad],
    skills: (payload.skillIndexes as number[])
      .slice(payload.offsets[ad], payload.offsets[ad + 1])
      .map((s, i) => `${payload.skills[s].slug}:${payload.halfWeights[payload.offsets[ad] + i]}`),
  }));
}

/** How many ads a search for these words finds: they are looked for in title and company. */
export function searchHits(ads: readonly LiveAd[], words: string) {
  const q = words.toLowerCase();
  return ads.filter(
    (ad) => ad.title.toLowerCase().includes(q) || ad.company.toLowerCase().includes(q),
  ).length;
}

/** Words that the search box takes as they are. */
export const searchable = (words: string) => words === words.trim() && words.length <= 100;
