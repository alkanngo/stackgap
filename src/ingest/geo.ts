/**
 * Where a job is, read from the free text job boards publish. Every place of an ad is kept. Nothing
 * is guessed: a string that states no place gives none, and a name that two countries share counts
 * only beside its state or country.
 */
import type { AdLocation, Area } from "../contract";
import { areaOfCountry } from "../lib/regions";
import {
  ALPHA3,
  AREA_NAMES,
  AU_STATES,
  CA_PROVINCES,
  CITIES,
  COUNTRY_ALIASES,
  IN_STATES,
  ISO_CODES,
  LONE_CODES,
  NAMESAKES,
  NAME_LANGUAGES,
  OTHER_STATES,
  SHARED_CITIES,
  US_STATES,
} from "./places";

/** Lower case without accents or full stops, so that "U.S." and "Zürich" meet their entries. */
const fold = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.’]/g, "")
    .replace(/[\s\u00a0-]+/g, " ")
    .trim();

type Entry =
  | { type: "country"; country: string }
  | { type: "city"; name: string; home: string | null }
  | { type: "state"; name: string; country: string }
  | { type: "georgia" }
  | { type: "area"; areas: Area[] };

const names = new Map<string, Entry>();
const countryNames = new Map<string, string>();
/** Later tables win over earlier ones. */
const put = (name: string, entry: Entry) => names.set(fold(name), entry);

for (const [list, country] of [
  [Object.values(US_STATES), "US"],
  [Object.values(CA_PROVINCES), "CA"],
  [Object.values(AU_STATES), "AU"],
  [IN_STATES, "IN"],
  ...Object.entries(OTHER_STATES).map(([code, states]) => [states.split("|"), code] as const),
] as const) {
  for (const name of list) put(name, { type: "state", name, country });
}
for (const language of NAME_LANGUAGES) {
  const display = new Intl.DisplayNames([language], { type: "region", fallback: "none" });
  for (const code of ISO_CODES) {
    const name = display.of(code);
    if (name) countryNames.set(fold(name), code);
  }
}
for (const [code, aliases] of Object.entries(COUNTRY_ALIASES)) {
  for (const alias of aliases.split("|")) countryNames.set(fold(alias), code);
}
// "island" is Iceland in German and Swedish, and part of many English place names.
for (const ambiguous of ["georgia", "jersey", "island"]) countryNames.delete(ambiguous);
for (const [name, country] of countryNames) names.set(name, { type: "country", country });
for (const [home, cities] of Object.entries(CITIES)) {
  for (const spellings of cities.split("|").filter(Boolean)) {
    const all = spellings.split("=");
    for (const spelling of all) put(spelling, { type: "city", name: all[0]!, home });
  }
}
for (const spellings of SHARED_CITIES) {
  const all = spellings.split("=");
  for (const spelling of all) put(spelling, { type: "city", name: all[0]!, home: null });
}
for (const [areas, list] of Object.entries(AREA_NAMES)) {
  for (const name of list.split("|")) {
    put(name, { type: "area", areas: areas.split(" ") as Area[] });
  }
}
put("georgia", { type: "georgia" });

const CJK = /[\p{sc=Han}\p{sc=Hangul}\p{sc=Hiragana}\p{sc=Katakana}]/u;
const CJK_NAMES = [...names.keys()]
  .filter((name) => CJK.test(name))
  .sort((a, b) => b.length - a.length);
const LONGEST = 6;

/** Words that say how or whether one is placed, never where. */
const NOISE = new Set(
  (
    "remote hybrid onsite on site office offices hq headquarters based flexible friendly anywhere " +
    "worldwide global globally distributed multiple various locations location city area metro " +
    "greater region team teams in the of any work working from home first wfh preferred only " +
    "optional or and na tbd fully full time part within across all other select country countries " +
    "nationwide virtual telecommute travel required eligible hours timezone timezones zone zones " +
    "us uk eu remoto perm blank international"
  ).split(" "),
);

const REMOTE =
  /(?<![\p{L}])(?:remote|home[- ]based|distributed|anywhere|work from home|telecommute|wfh)(?![\p{L}])|(?<![\p{L}])remoto(?![\p{L}])|リモート|远程/iu;
export const isRemoteText = (value: string) => REMOTE.test(value);

/** "Remote" as a way of working: not "remote sensing", "no remote" or "50% distans". */
const PLAINLY_REMOTE =
  /(?<![\p{L}])(?<!(?:no|not|non|partly|partial|partially|occasional|occasionally)[\s-])(?<!(?<!\d)\d{1,2}\s?%\s)(?:remote|remoto|distans)(?![\p{L}])(?![\s-]+(?:sensing|control|assist|support|access|monitoring|desktop|operat|pilot|hands|systems?|site|device|management|diagnos|vehicle|driving))/iu;
const PARTLY_REMOTE =
  /hybrid\s*(?:[/&+,-]|or|and)?\s*remot|remot(?:e|o)\s*(?:[/&+,-]|or|and)?\s*hybrid/i;

/**
 * True when a title or a location string says in plain words that the job is remote. A string
 * may name several places; one remote place among them is enough. Never read from body text.
 */
export const saysRemote = (value: string): boolean =>
  value.split(/[;|•]/).some((part) => !PARTLY_REMOTE.test(part) && PLAINLY_REMOTE.test(part));

/** Location strings that say how one works and not where. */
export const isPlaceless = (value: string) =>
  /^(?:hybrid|in[- ]office|on[- ]?site|office|hq|headquarters|n\/?a|tbd|distributed|multiple(?: locations)?|various(?: locations)?|\d+ locations)?$/i.test(
    value.trim(),
  );

/** The country a name or code means, or null. Read for structured addresses. */
export function countryByName(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  if (text === "UK") return "GB";
  if (/^[A-Z]{2}$/.test(text)) return ISO_CODES.includes(text) ? text : null;
  return ALPHA3[text] ?? countryNames.get(fold(text)) ?? null;
}

/** The country a city lies in, or null for a city that is unknown or shared. */
export function countryOfCity(city: string): string | null {
  const entry = names.get(fold(city));
  return entry?.type === "city" ? entry.home : null;
}

/** Whether a city of this name can lie in that country. */
export function cityFits(city: string, country: string): boolean {
  const home = countryOfCity(city);
  if (home === null || home === country) return true;
  const entry = names.get(fold(city));
  const name = entry?.type === "city" ? entry.name : city;
  return NAMESAKES[name]?.split(" ").includes(country) ?? false;
}

type Token =
  | Entry
  | { type: "code"; code: string }
  /** Words this table does not know: a town, when a state or country follows. */
  | { type: "town"; name: string }
  | { type: "break" };

/** `comma`: the token is written right after the one before, as its qualifier. */
type Read = Token & { comma?: boolean };

/** One chunk between separators, as the entries it names. */
function readChunk(chunk: string): Token[] {
  // "NY office", "OH Data Center": what follows the place says nothing about where it is.
  const text = chunk
    .trim()
    .replace(/\s+(?:office|data cent(?:er|re)|hq|campus|headquarters)$/i, "");
  if (!text) return [];
  // "SF" and "NYC" are cities written short, not codes.
  if (
    (/^[A-Z]{2,3}$/.test(text) && names.get(fold(text))?.type !== "city") ||
    /^(?:U\.S\.(?:A\.)?|U\.K\.)$/.test(text)
  ) {
    const code = text.replace(/\./g, "");
    if (code === "EU") return [{ type: "area", areas: ["europe"] }];
    if (code === "UK") return [{ type: "country", country: "GB" }];
    if (ALPHA3[code]) return [{ type: "country", country: ALPHA3[code] }];
    if (code === "US") return [{ type: "country", country: "US" }];
    if (code.length === 2 || AU_STATES[code]) return [{ type: "code", code }];
  }
  if (CJK.test(text)) {
    const name = CJK_NAMES.find((n) => fold(text).includes(n));
    return name ? [names.get(name)!] : [];
  }
  // "Berlin-Trion": a hyphenated word this table does not know is read as its parts.
  const words = text
    .split(/\s+/)
    .flatMap((word) => (word.includes("-") && !names.has(fold(word)) ? word.split("-") : [word]))
    .filter(Boolean);
  const found: Token[] = [];
  const unknown: string[] = [];
  for (let i = 0; i < words.length;) {
    let size = Math.min(LONGEST, words.length - i);
    let entry: Entry | undefined;
    for (; size > 0; size--) {
      const phrase = words.slice(i, i + size).join(" ");
      entry = names.get(fold(phrase));
      // "us" in lower case is a word, not the country; "cet" or "amer" only when written as names.
      if (entry && size === 1 && /^(?:us|uk|eu)$/i.test(phrase)) entry = undefined;
      if (entry) break;
    }
    if (entry) {
      found.push(entry);
      i += size;
      continue;
    }
    const word = words[i]!;
    if (/^(?:US|U\.S\.?)$/.test(word)) found.push({ type: "country", country: "US" });
    else if (/^(?:UK|U\.K\.?)$/.test(word)) found.push({ type: "country", country: "GB" });
    else if (word === "EU") found.push({ type: "area", areas: ["europe"] });
    else if (!NOISE.has(fold(word))) unknown.push(word);
    i++;
  }
  const town = unknown.join(" ");
  if (found.length === 0 && /^\p{Lu}[\p{L} '’.-]{1,40}$/u.test(town) && unknown.length <= 4) {
    return [{ type: "town", name: town }];
  }
  return found;
}

/** Splits a string into its tokens; `break` where a new place surely begins. */
function read(location: string): Read[] {
  const text = location
    .normalize("NFC")
    .replace(/Washington,?\s+D\.?C\.?(?![\p{L}])/giu, "Washington DC")
    .replace(/Washington,\s+District of Columbia/giu, "Washington DC")
    // "US-NYC", "US-CA-Menlo Park", "Remote-Europe": a dash beside a code or a way of working.
    .replace(/\b([A-Z]{2,3}|Remote|Hybrid|Onsite)-(?=\p{Lu})/gu, "$1 - ")
    .replace(/(?<=\p{L})-(?=(?:Remote|Hybrid)\b)/gu, " - ")
    .replace(/\bN\/A\b/gi, " ")
    .replace(/(?<![\p{L}])D\.C\./gu, "DC")
    // "(Fremont St)", "(260 Burwood Rd)": a street is not a town.
    .replace(/\([^)]*\b(?:St|Street|Rd|Road|Ave|Avenue|Blvd)\b\.?[^)]*\)/g, " ")
    .replace(/-(?=\s|$)/gu, " - ");
  const out: Read[] = [];
  for (const segment of text.split(/[;|•·\n+]|\/|\s(?:or|and|&|oder|eller|ou)\s|\s&|&\s/u)) {
    let comma = false;
    out.push({ type: "break" });
    for (const piece of segment.split(
      /(,|\(|\)|\[|\]|:|、|，|\s[-–—]+\s|\s[-–—]+|[-–—]+\s|[–—])/u,
    )) {
      if (/^(?:,|、|，)$/.test(piece)) comma = true;
      else if (/^(?:\(|\)|\[|\]|:|\s*[-–—]+\s*)$/u.test(piece)) comma = false;
      else {
        const tokens = readChunk(piece);
        tokens.forEach((token, i) => out.push({ ...token, comma: comma && i === 0 }));
        if (tokens.length) comma = false;
      }
    }
  }
  return out;
}

interface Draft {
  city: string | null;
  region: string | null;
  /** Stated in the string. */
  country: string | null;
  /** Where the city lies when nothing else is stated. */
  home: string | null;
  /** A leading two-letter code, waiting for the city it qualifies. */
  code: string | null;
}
const empty = (): Draft => ({ city: null, region: null, country: null, home: null, code: null });

const stateOf = (code: string, country: string | null): string | null =>
  (country === "US"
    ? US_STATES[code]
    : country === "CA"
      ? CA_PROVINCES[code]
      : country === "AU"
        ? AU_STATES[code]
        : // "Amsterdam, NH" is North Holland, not New Hampshire.
          country === "NL" && code === "NH"
          ? "Noord-Holland"
          : undefined) ?? null;

/** A code with no city to lean on. */
function loneCode(code: string): { country: string; region: string | null } | null {
  if (LONE_CODES.has(code)) return { country: code, region: null };
  if (ISO_CODES.includes(code)) return null;
  if (US_STATES[code]) return { country: "US", region: US_STATES[code] };
  if (AU_STATES[code]) return { country: "AU", region: AU_STATES[code] };
  return null;
}

/** All places one string names, in its order. */
export function parsePlaces(location: string): AdLocation[] {
  const places: AdLocation[] = [];
  let draft = empty();
  let town: string | null = null;
  const flush = () => {
    let { city, region, country } = draft;
    country ??= draft.home;
    if (draft.code && !country) {
      const lone = loneCode(draft.code);
      if (lone) ({ country, region } = lone);
    }
    // A city that two countries share, with neither stated, is no place.
    if (country) places.push({ city, region, country, area: areaOfCountry(country) });
    draft = empty();
    city = null;
  };
  /** Whether a state or country can qualify the city already read. */
  const contradicts = (country: string) =>
    draft.city !== null && draft.home !== null && !cityFits(draft.city, country);
  const takeTown = (comma: boolean | undefined) => {
    if (town && comma && !draft.city && !draft.country) draft.city = town;
  };

  const state = (name: string, country: string, override: boolean) => {
    if (draft.region || (draft.country && draft.country !== country)) flush();
    if (!override && contradicts(country)) flush();
    draft.region = name;
    draft.country = country;
  };
  const stated = (country: string, override: boolean) => {
    if (draft.country && draft.country !== country) flush();
    if (!override && contradicts(country)) flush();
    draft.country = country;
  };

  for (const token of read(location)) {
    switch (token.type) {
      case "break":
        flush();
        break;
      case "town":
        break;
      case "city": {
        // "Melbourne, Victoria": the state, not the city of that name in Canada.
        if (token.name === "Victoria" && token.comma && draft.home === "AU") {
          state("Victoria", "AU", true);
          break;
        }
        const elsewhere =
          draft.country !== null && token.home !== null && !cityFits(token.name, draft.country);
        if (draft.city || elsewhere) flush();
        draft.city = token.name;
        draft.home = token.home;
        const code = draft.code;
        if (code) {
          const region = stateOf(code, token.home);
          if (region) {
            draft.region = region;
            draft.country = token.home;
          } else if (ISO_CODES.includes(code) && cityFits(token.name, code)) draft.country = code;
          else if (US_STATES[code]) {
            draft.region = US_STATES[code];
            draft.country = "US";
          }
          draft.code = null;
        }
        break;
      }
      case "country":
        takeTown(token.comma);
        stated(token.country, false);
        break;
      case "state":
        takeTown(token.comma);
        state(token.name, token.country, false);
        break;
      case "georgia": {
        takeTown(token.comma);
        const country = draft.country ?? draft.home;
        if (country === "US") state("Georgia", "US", true);
        else if (country === "GE") stated("GE", true);
        break;
      }
      case "code": {
        takeTown(token.comma);
        const { code } = token;
        const country = draft.country ?? draft.home;
        if (code === country) draft.country = code;
        else if (stateOf(code, country)) state(stateOf(code, country)!, country!, true);
        else if (draft.city && token.comma) {
          // "Paris, TX", "London, ON". An unknown town before DE or IN could be either.
          const unsure = draft.home === null && (code === "DE" || code === "IN");
          if (unsure) break;
          // "London, CA" is Canada: London is known to exist there, and not as a town of a state.
          if (ISO_CODES.includes(code) && NAMESAKES[draft.city]?.split(" ").includes(code)) {
            stated(code, true);
          } else if (US_STATES[code]) state(US_STATES[code], "US", true);
          else if (CA_PROVINCES[code]) state(CA_PROVINCES[code], "CA", true);
          else if (ISO_CODES.includes(code)) stated(code, true);
        } else {
          if (draft.city || draft.country || draft.code) flush();
          draft.code = code;
        }
        break;
      }
      case "area": {
        // "Oakland, California, United States, AMER": a tag on the place just named.
        const named = areaOfCountry(draft.country ?? draft.home);
        if (token.comma && named && token.areas.includes(named)) break;
        flush();
        for (const area of token.areas) {
          places.push({ city: null, region: null, country: null, area });
        }
        break;
      }
    }
    town = token.type === "town" ? token.name : null;
  }
  flush();
  return tidy(places);
}

/** Countries and territories that are also a city, so their name may stand as one. */
const CITY_STATES = new Set(
  "singapore|hong kong|macau|macao|luxembourg|monaco|gibraltar|djibouti|san marino".split("|"),
);
/** US states whose name is also a large city. */
const CITY_AND_STATE = new Set(["New York", "Washington"]);

/**
 * A structured address can repeat a country or a state in its city field: "Poland" in Poland,
 * "Virginia" in the United States. That is no city. Real cities that share a state's name stay.
 */
function withoutFalseCity(place: AdLocation): AdLocation {
  const { city, region, country } = place;
  if (!city || !country || CITY_STATES.has(fold(city))) return place;
  const nation = countryByName(city) === country;
  const state =
    country === "US" &&
    !CITY_AND_STATE.has(city) &&
    Object.values(US_STATES).includes(city) &&
    (!region || region === city);
  if (!nation && !state) return place;
  return { ...place, city: null, region: nation && region === city ? null : region };
}

/** Drops repeats, and a country or area that a more exact place of the list already says. */
export function tidy(places: readonly AdLocation[]): AdLocation[] {
  // "New York; New York, NY" is one city: the entry that also names the state stands for it.
  const unique = new Map<string, AdLocation>();
  for (const p of places.map(withoutFalseCity)) {
    const key = `${p.country}|${p.city}|${p.city ? "" : p.region}|${p.area}`;
    const known = unique.get(key);
    if (!known || (!known.region && p.region)) unique.set(key, p);
  }
  const all = [...unique.values()];
  return all.filter((p) => {
    if (p.city) return true;
    return !all.some(
      (q) =>
        q !== p &&
        (p.country
          ? q.country === p.country && (q.city !== null || (!p.region && q.region !== null))
          : q.country !== null && q.area === p.area),
    );
  });
}

/** One location as a board states it; the structured fields belong to this one only. */
export interface Location {
  name: string;
  country?: string | null;
  city?: string | null;
  region?: string | null;
}

/**
 * The places of one stated location. The words win; the structured address fills what they leave
 * open, and speaks alone when they name no place.
 */
function placesOfOne(location: string | Location): AdLocation[] {
  const given: Location = typeof location === "string" ? { name: location } : location;
  const parsed = parsePlaces(given.name);
  const country = countryByName(given.country);
  if (!country) return parsed;
  const city = given.city?.trim() || null;
  const region = given.region?.trim() || null;
  const area = areaOfCountry(country);
  if (parsed.length === 0) {
    // "Cambridge" beside a British address is Cambridge; "HQ" is the address's city.
    const named = city && cityFits(city, country) ? city : null;
    return [{ city: named, region: named ? region : null, country, area }];
  }
  const [only] = parsed;
  if (parsed.length === 1 && only!.country === country) {
    const fits = city && cityFits(city, country) && fold(given.name).includes(fold(city));
    return [
      {
        ...only!,
        city: only!.city ?? (fits ? city : null),
        region: only!.region ?? (only!.city || fits ? region : null),
      },
    ];
  }
  return parsed;
}

/** Every place of the stated locations, the main one first. */
export function placesOf(locations: readonly (string | Location)[]): AdLocation[] {
  return tidy(locations.flatMap(placesOfOne));
}
