/** Extracts the skills of every ad in one cache file. */
import { parentPort, workerData } from "node:worker_threads";
import { extract } from "../lib/extract";
import { eachCachedAd } from "./cache";
import { fingerprint } from "./reposts";

export interface ExtractedAd {
  id: string;
  month: string;
  employer: string;
  skills: string[];
  length: number;
  print: Uint32Array;
}

const ads: ExtractedAd[] = [];
await eachCachedAd(workerData as string, ({ id, publicationMonth, title, text, company }) => {
  ads.push({
    id,
    month: publicationMonth,
    employer: company,
    skills: extract({ title, text, company }).map((s) => s.slug),
    length: text.length,
    print: fingerprint(text),
  });
});
parentPort?.postMessage(
  ads,
  ads.map((ad) => ad.print.buffer as ArrayBuffer),
);
