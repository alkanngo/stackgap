/** Where a job is, read from the free-text locations job boards publish. */

/** Country code by the country and city names seen on the boards. Europe, then the Gulf. */
const PLACES: readonly (readonly [code: string, names: string])[] = [
  ["ES", "spain|españa|madrid|barcelona|valencia|malaga|málaga|seville|sevilla|bilbao"],
  ["AE", "dubai|united arab emirates|uae"],
  ["SE", "sweden|stockholm|gothenburg|göteborg|malmö|malmo"],
  ["NO", "norway|oslo"],
  ["DK", "denmark|copenhagen|aarhus"],
  ["FI", "finland|helsinki"],
  ["IS", "iceland"],
  ["DE", "germany|berlin|munich|hamburg|cologne|frankfurt"],
  ["GB", "united kingdom|uk|england|scotland|london|manchester|edinburgh|cambridge"],
  ["IE", "ireland|dublin"],
  ["FR", "france|paris|lyon"],
  ["NL", "netherlands|amsterdam|utrecht|rotterdam"],
  ["BE", "belgium|brussels"],
  ["LU", "luxembourg"],
  ["CH", "switzerland|zurich|zürich|geneva"],
  ["AT", "austria|vienna"],
  ["IT", "italy|milan|rome"],
  ["PT", "portugal|lisbon|porto"],
  ["PL", "poland|warsaw|krakow|kraków|wroclaw"],
  ["CZ", "czechia|czech republic|prague|brno"],
  ["SK", "slovakia|bratislava"],
  ["HU", "hungary|budapest"],
  ["RO", "romania|bucharest|cluj"],
  ["BG", "bulgaria|sofia"],
  ["GR", "greece|athens"],
  ["HR", "croatia|zagreb"],
  ["SI", "slovenia|ljubljana"],
  ["RS", "serbia|belgrade"],
  ["EE", "estonia|tallinn"],
  ["LV", "latvia|riga"],
  ["LT", "lithuania|vilnius"],
  ["UA", "ukraine|kyiv"],
  ["CY", "cyprus"],
  ["MT", "malta"],
];
const PLACE_PATTERNS = PLACES.map(
  ([code, names]) => [code, new RegExp(`(?<![\\p{L}])(?:${names})(?![\\p{L}])`, "iu")] as const,
);

/** A US or Canadian namesake ("Cambridge, MA", "Valencia, CA") is not the European place. */
const NORTH_AMERICA =
  /,\s*(?:A[LKZR]|CA|C[OT]|DC|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|ON|BC|QC)\b|united states|\busa?\b|canada/i;

const REGION = /(?<![\p{L}])(?:europe|european|emea|eea|eu|worldwide|global|anywhere)(?![\p{L}])/iu;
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

export interface Place {
  /** Every location string the board gives, main one first. */
  locations: readonly string[];
  remote: boolean;
}

/**
 * The location rule: based in Spain or Dubai, or remote and open to Europe. A remote role is open
 * to Europe when a location names Europe, EMEA, the world or a European country, or names no
 * place at all ("Remote").
 */
export function eligibility({ locations, remote }: Place): { country: string | null } | null {
  // One string can list several places: "London; Madrid" or "Berlin | Remote".
  const parts = locations
    .flatMap((l) => l.split(/[;|•]| or /i))
    .map((l) => l.trim())
    .filter(Boolean);
  const countries = parts.map(countryOf);
  const home = countries.find((c) => c === "ES" || c === "AE");
  if (home) return { country: home };
  if (!remote) return null;
  const european = countries.find((c) => c !== null);
  if (european) return { country: european };
  const open = parts.some((p) => REGION.test(p) && !NORTH_AMERICA.test(p));
  const nowhere = parts.length > 0 && parts.every((p) => BARE_REMOTE.test(p));
  return open || nowhere ? { country: null } : null;
}

/** Location strings that say how one works and not where. */
export const isPlaceless = (value: string) =>
  /^(?:hybrid|in[- ]office|on[- ]?site|office|n\/?a|distributed|multiple locations)?$/i.test(
    value.trim(),
  );

/** The city named by a location string, when it names one. */
export function cityOf(location: string): string | null {
  const first = location.split(/[;|•,(]| - | – /)[0]!.trim();
  if (!first || REMOTE.test(first) || REGION.test(first)) return null;
  if (
    /^(?:spain|united kingdom|uk|germany|france|united arab emirates|netherlands)$/i.test(first)
  ) {
    return null;
  }
  return countryOf(first) ? first : null;
}
