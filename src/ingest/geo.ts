/** Where a job is, read from the free-text locations job boards publish. */

/** Country and city names seen on the boards, per country code. Europe, then the Gulf. */
const PLACES: readonly (readonly [code: string, countries: string, cities: string])[] = [
  ["ES", "spain|españa", "madrid|barcelona|valencia|malaga|málaga|seville|sevilla|bilbao"],
  ["AE", "united arab emirates|uae", "dubai"],
  ["SE", "sweden", "stockholm|gothenburg|göteborg|malmö|malmo"],
  ["NO", "norway", "oslo"],
  ["DK", "denmark", "copenhagen|aarhus"],
  ["FI", "finland", "helsinki"],
  ["IS", "iceland", "reykjavik"],
  ["DE", "germany", "berlin|munich|hamburg|cologne|frankfurt"],
  [
    "GB",
    "united kingdom|uk|england|scotland",
    "london|manchester|edinburgh|cambridge|cardiff|bristol",
  ],
  ["IE", "ireland", "dublin"],
  ["FR", "france", "paris|lyon"],
  ["NL", "netherlands", "amsterdam|utrecht|rotterdam"],
  ["BE", "belgium", "brussels"],
  ["LU", "luxembourg", ""],
  ["CH", "switzerland", "zurich|zürich|geneva|lausanne"],
  ["AT", "austria", "vienna"],
  ["IT", "italy", "milan|rome"],
  ["PT", "portugal", "lisbon|porto"],
  ["PL", "poland", "warsaw|krakow|kraków|wroclaw|gdansk"],
  ["CZ", "czechia|czech republic", "prague|brno"],
  ["SK", "slovakia", "bratislava"],
  ["HU", "hungary", "budapest"],
  ["RO", "romania", "bucharest|cluj"],
  ["BG", "bulgaria", "sofia"],
  ["GR", "greece", "athens"],
  ["HR", "croatia", "zagreb"],
  ["SI", "slovenia", "ljubljana"],
  ["RS", "serbia", "belgrade"],
  ["EE", "estonia", "tallinn"],
  ["LV", "latvia", "riga"],
  ["LT", "lithuania", "vilnius"],
  ["UA", "ukraine", "kyiv"],
  ["CY", "cyprus", "limassol|nicosia"],
  ["MT", "malta", ""],
];
const words = (names: string) => new RegExp(`(?<![\\p{L}])(?:${names})(?![\\p{L}])`, "iu");
const PLACE_PATTERNS = PLACES.map(
  ([code, countries, cities]) =>
    [code, words([countries, cities].filter(Boolean).join("|"))] as const,
);
const CITY_COUNTRY = new Map(
  PLACES.flatMap(([code, , cities]) =>
    cities
      .split("|")
      .filter(Boolean)
      .map((c) => [c, code]),
  ),
);
const ANY_CITY = words([...CITY_COUNTRY.keys()].join("|"));
const COUNTRY_NAME = words(PLACES.map(([, countries]) => countries).join("|"));

/** The country a known city lies in, or null for a city this table does not know. */
export const countryOfCity = (city: string): string | null =>
  CITY_COUNTRY.get(city.trim().toLowerCase()) ?? null;

/** A US or Canadian namesake ("Cambridge, MA", "Valencia, CA") is not the European place. */
const NORTH_AMERICA =
  /,\s*(?:A[LKZR]|CA|C[OT]|DC|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|ON|BC|QC)\b|united states|\busa?\b|canada/i;

/** Names that open a role to Europe by themselves. */
const EUROPE = /(?<![\p{L}])(?:europe|european|emea|eea|eu)(?![\p{L}])/iu;
/** Names that open it unless the same string narrows them to somewhere else. */
const ANYWHERE = /(?<![\p{L}])(?:worldwide|global|anywhere)(?![\p{L}])/iu;
const ELSEWHERE =
  /(?<![\p{L}])(?:americas?|latam|latin america|apac|asia|africa|india|australia|new zealand|japan|china|singapore|brazil|mexico|argentina|colombia|israel)(?![\p{L}])/iu;
const EU = new Set(
  "AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" "),
);
const REMOTE =
  /(?<![\p{L}])(?:remote|home[- ]based|distributed|anywhere|work from home)(?![\p{L}])/iu;
const BARE_REMOTE = /^(?:fully )?remote(?: ?- ?)?$/i;

export function countryOf(location: string): string | null {
  for (const [code, pattern] of PLACE_PATTERNS) {
    if (!pattern.test(location)) continue;
    // Only an unmistakable country name outweighs the American form.
    if (NORTH_AMERICA.test(location) && !/spain|dubai|united kingdom|\buk\b/i.test(location)) {
      return null;
    }
    return code;
  }
  return null;
}

export const isRemoteText = (value: string) => REMOTE.test(value);

/** One location as a board states it; the address, when given, belongs to this one only. */
export interface Location {
  name: string;
  country?: string | null;
  city?: string | null;
  region?: string | null;
}

export interface Place {
  /** Every location the board gives, main one first. */
  locations: readonly (string | Location)[];
  remote: boolean;
  /** Title and ad text, read only when the locations say no more than "Remote". */
  text?: string;
}

/** A real place: the parts always belong together. */
export interface Eligible {
  country: string | null;
  city: string | null;
  region: string | null;
}

const RESTRICTED =
  "(?:the )?(?:US|U\\.S\\.(?:A\\.)?|USA|United States|Canada|North America|(?:the )?Americas|LATAM|Latin America|APAC|Asia|India|Australia|Brazil|Mexico|Israel|UK|United Kingdom|Switzerland|Norway)";
/** Sentences that tie a "Remote" role to one region. */
const LIMITS: readonly RegExp[] = [
  // "must be based in the US", "authorized to work in Canada", "remote within the United States"
  `\\b(?:[Bb]ased|[Ll]ocated|[Rr]eside|[Rr]esiding|[Rr]esident|[Ll]ive|[Ll]iving|(?:[Ee]ligible|[Aa]uthori[sz]ed|[Rr]ight) to work|[Rr]emote(?:ly)?|[Hh]iring|[Aa]pplicants?|[Cc]andidates?)\\b[^.\\n]{0,40}?\\b(?:in|within|from|across)\\s+${RESTRICTED}(?![\\p{L}])`,
  // "US only", "US-based candidates", "Remote (US)", "Remote - Canada"
  `(?<![\\p{L}])${RESTRICTED}(?:[- ](?:only|[Bb]ased (?:candidates|applicants|role|position))|[- ][Rr]emote)(?![\\p{L}])`,
  `\\b[Rr]emote\\s*(?:\\(|[-–,:|])\\s*${RESTRICTED}(?![\\p{L}])`,
  // "work Pacific Time hours", "in a US time zone". A few hours of overlap is not a limit.
  `\\b(?:[Ww]ork(?:ing)?|[Bb]ased|[Ll]ocated|in an?)\\b[^.\\n]{0,30}?\\b(?:US|U\\.S\\.|North American|Americas?|Eastern|Pacific|Central|Mountain|EST|PST|EDT|PDT)[ -](?:(?:Standard |Daylight )?[Tt]ime(?:[ -]?[Zz]ones?)?(?: hours)?|hours|[Tt]ime[ -]?[Zz]ones?)\\b`,
].map((source) => new RegExp(source, "u"));

/** Pay ranges by country, and time-zone spans that reach Europe, limit nothing. */
const NOT_A_LIMIT =
  /^\W*(?:for|if)\b|(?<![\p{L}])(?:pay|salary|compensation)(?![\p{L}])|\bUTC|\bGMT|\bCET\b|[$£€]\s?\d/iu;

/** True when the text ties the role to a region that is not Europe. */
export function limitsRegion(text: string): boolean {
  // A sentence that also names Europe offers it as one of the places.
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .some(
      (sentence) =>
        LIMITS.some((re) => re.test(sentence)) &&
        !NOT_A_LIMIT.test(sentence) &&
        !EUROPE.test(sentence) &&
        !/(?<![\p{L}])(?:spain|germany|france|netherlands|ireland|poland|portugal|italy|sweden)(?![\p{L}])/iu.test(
          sentence,
        ),
    );
}

interface Part extends Eligible {
  name: string;
}

/** One string can list several places: "London; Madrid" or "Europe or US". */
function partsOf(location: string | Location): Part[] {
  const given: Location = typeof location === "string" ? { name: location } : location;
  const names = given.name
    .split(/[;|•]| or /i)
    .map((name) => name.trim())
    .filter(Boolean);
  return names.map((name) => {
    const stated = countryOf(given.country ?? "");
    const named = countryOf(name);
    const country = named ?? (NORTH_AMERICA.test(name) ? null : stated);
    // The structured address describes this location only when it does not contradict its name.
    const fits = names.length === 1 && country !== null && (stated === null || stated === country);
    const locality = fits ? (given.city?.trim() ?? "") : "";
    const known = countryOfCity(locality);
    const addressCity =
      locality &&
      name.toLowerCase().includes(locality.toLowerCase()) &&
      (!known || known === country)
        ? locality
        : null;
    const city = country ? (addressCity ?? cityOf(name, country)) : null;
    return { name, country, city, region: addressCity ? given.region?.trim() || null : null };
  });
}

/** Among equally eligible places, the first that names a city. */
const pick = (parts: Part[]): Eligible | null => {
  const best = parts.find((p) => p.city) ?? parts[0];
  return best ? { country: best.country, city: best.city, region: best.region } : null;
};

const NOWHERE: Eligible = { country: null, city: null, region: null };

/**
 * The location rule: based in Spain or Dubai, or remote and open to Europe. A remote role is open
 * to Europe when a location names Europe, EMEA, an EU country or the whole world. A role limited
 * to one country outside the EU is not. A bare "Remote" passes unless the text limits it. The
 * result is the one place that made the ad eligible.
 */
export function eligibility({ locations, remote, text }: Place): Eligible | null {
  const parts = locations.flatMap(partsOf);
  const home = pick(parts.filter((p) => p.country === "ES" || p.country === "AE"));
  if (home) return home;
  if (!remote) return null;
  const member = pick(parts.filter((p) => p.country !== null && EU.has(p.country)));
  if (member) return member;
  const open = parts.some(
    ({ name }) =>
      EUROPE.test(name) ||
      (ANYWHERE.test(name) && !NORTH_AMERICA.test(name) && !ELSEWHERE.test(name)),
  );
  if (open) return NOWHERE;
  const bare = parts.length > 0 && parts.every((p) => BARE_REMOTE.test(p.name));
  return bare && !limitsRegion(text ?? "") ? NOWHERE : null;
}

/** True for a location that names a region outside Europe and nothing in it: "Remote, US". */
export const isOutsideEurope = (value: string) =>
  !EUROPE.test(value) && (NORTH_AMERICA.test(value) || ELSEWHERE.test(value));

/** Location strings that say how one works and not where. */
export const isPlaceless = (value: string) =>
  /^(?:hybrid|in[- ]office|on[- ]?site|office|n\/?a|distributed|multiple locations)?$/i.test(
    value.trim(),
  );

/**
 * The city a location string names within `country`: a known city of that country, or the first
 * part of "Town, Country". Null for a country or "Remote" alone.
 */
export function cityOf(location: string, country: string): string | null {
  for (const match of location.matchAll(new RegExp(ANY_CITY.source, "giu"))) {
    if (countryOfCity(match[0]) === country && !NORTH_AMERICA.test(location)) return match[0];
  }
  const pair = /^\s*([\p{Lu}][\p{L} .'-]+?)\s*,\s*([^,()]+?)\s*$/u.exec(location);
  if (!pair || !COUNTRY_NAME.test(pair[2]!) || countryOf(pair[2]!) !== country) return null;
  const town = pair[1]!;
  const notATown = [REMOTE, EUROPE, ANYWHERE, ELSEWHERE, COUNTRY_NAME, ANY_CITY];
  return notATown.some((re) => re.test(town)) ? null : town;
}
