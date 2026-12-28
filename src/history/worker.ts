/** Extracts the skills of every ad in one cache file. */
import { parentPort, workerData } from "node:worker_threads";
import { extract } from "../lib/extract";
import { eachCachedAd } from "./cache";

/** id, month, text length, skill slugs, employer. */
export type ExtractedAd = [string, string, number, string[], string];

const ads: ExtractedAd[] = [];
await eachCachedAd(workerData as string, (ad) => {
  const skills = extract({ title: ad.title, text: ad.text, company: ad.company });
  const slugs = skills.map((s) => s.slug);
  ads.push([ad.id, ad.publicationMonth, ad.text.length, slugs, ad.company]);
});
parentPort?.postMessage(ads);
