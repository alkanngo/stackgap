/**
 * The field of one region (SPEC 11.3): the payload with only the ads that stand in it, so that
 * changing region needs no fetch. Scoring, advice and layout read it like any payload.
 */
import type { Region } from "../contract/core";
import type { FieldPayload } from "../contract/field";
import { REGION_BITS } from "../lib/regions";

/** One filtered copy per payload and region, made when first asked for. */
const made = new WeakMap<FieldPayload, Map<Region, FieldPayload>>();

export function payloadForRegion(payload: FieldPayload, region: Region): FieldPayload {
  if (region === "worldwide") return payload;
  let byRegion = made.get(payload);
  if (!byRegion) made.set(payload, (byRegion = new Map()));
  let found = byRegion.get(region);
  if (!found) byRegion.set(region, (found = filter(payload, REGION_BITS[region])));
  return found;
}

function filter(payload: FieldPayload, bit: number): FieldPayload {
  const { regions, offsets, skillIndexes, halfWeights } = payload;
  const kept = new Int32Array(regions.length);
  let ads = 0;
  let pairs = 0;
  for (let i = 0; i < regions.length; i++) {
    if ((regions[i]! & bit) === 0) continue;
    kept[ads++] = i;
    pairs += offsets[i + 1]! - offsets[i]!;
  }
  const at = kept.subarray(0, ads);
  const take = <T>(column: readonly T[]): T[] => {
    const out = new Array<T>(ads);
    for (let n = 0; n < ads; n++) out[n] = column[at[n]!]!;
    return out;
  };
  const nextOffsets = new Array<number>(ads + 1);
  const nextSkills = new Array<number>(pairs);
  const nextWeights = new Array<(typeof halfWeights)[number]>(pairs);
  nextOffsets[0] = 0;
  let k = 0;
  for (let n = 0; n < ads; n++) {
    const i = at[n]!;
    for (let from = offsets[i]!; from < offsets[i + 1]!; from++, k++) {
      nextSkills[k] = skillIndexes[from]!;
      nextWeights[k] = halfWeights[from]!;
    }
    nextOffsets[n + 1] = k;
  }
  return {
    ...payload,
    ids: take(payload.ids),
    titles: take(payload.titles),
    companies: take(payload.companies),
    sources: take(payload.sources),
    workplaces: take(payload.workplaces),
    regions: take(regions),
    languages: take(payload.languages),
    offsets: nextOffsets,
    skillIndexes: nextSkills,
    halfWeights: nextWeights,
  };
}
