/** Regions: their names, the URL value, which area a country lies in, the field's bits. */
import { REGIONS, type Area, type Region } from "../contract/core";

export const REGION_NAMES: Record<Region, string> = {
  worldwide: "Worldwide",
  "north-america": "North America",
  europe: "Europe",
  sweden: "Sweden",
  "asia-pacific": "Asia-Pacific",
  remote: "Remote",
};

/** `?region=`: anything that is not a region is Worldwide. */
export function parseRegion(value: unknown): Region {
  const one: unknown = Array.isArray(value) ? value[0] : value;
  return REGIONS.find((region) => region === one) ?? "worldwide";
}

const codes = (list: string) => new Set(list.split(" "));
const NORTH_AMERICA = codes("US CA MX");
/** Geographic Europe, with the United Kingdom, Switzerland, Norway, Ukraine and Türkiye. */
const EUROPE = codes(
  "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT " +
    "LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SJ SK SM TR UA VA XK",
);
/** South, East and South-East Asia, Australia, New Zealand and the Pacific. */
const ASIA_PACIFIC = codes(
  "AF BD BT IN LK MV NP PK CN HK JP KP KR MN MO TW BN ID KH LA MM MY PH SG TH TL VN " +
    "AS AU CK FJ FM GU KI MH MP NC NR NU NZ PF PG PW SB TK TO TV VU WF WS",
);

/** Null only for no country: a known country outside the three areas is `elsewhere`. */
export function areaOfCountry(country: string | null | undefined): Area | null {
  if (!country) return null;
  if (NORTH_AMERICA.has(country)) return "north-america";
  if (EUROPE.has(country)) return "europe";
  if (ASIA_PACIFIC.has(country)) return "asia-pacific";
  return "elsewhere";
}

/** The bits of `FieldPayload.regions`. */
export const REGION_BITS = {
  "north-america": 1,
  europe: 2,
  sweden: 4,
  "asia-pacific": 8,
  remote: 16,
} as const satisfies Record<Exclude<Region, "worldwide">, number>;

/** The bitmask of `live_ads.regions`; `elsewhere` and `unknown` have no bit. */
export function regionBits(regions: readonly string[]): number {
  let bits = 0;
  for (const region of regions) {
    if (Object.hasOwn(REGION_BITS, region)) bits |= REGION_BITS[region as keyof typeof REGION_BITS];
  }
  return bits;
}

/** Whether an ad with these bits stands in the region. */
export function inRegion(bits: number, region: Region): boolean {
  return region === "worldwide" || (bits & REGION_BITS[region]) !== 0;
}
