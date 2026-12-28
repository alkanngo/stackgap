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

export interface Place {
  /** Every location string the board gives, main one first. */
  locations: readonly string[];
  remote: boolean;
  /** Title and ad text, read only when the locations say no more than "Remote". */
  text?: string;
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

/**
 * The location rule: based in Spain or Dubai, or remote and open to Europe. A remote role is open
 * to Europe when a location names Europe, EMEA, an EU country or the whole world. A role limited
 * to one country outside the EU is not. A bare "Remote" passes unless the text limits it.
 */
export function eligibility({ locations, remote, text }: Place): { country: string | null } | null {
  // One string can list several places: "London; Madrid" or "Europe or US".
  const parts = locations
    .flatMap((l) => l.split(/[;|•]| or /i))
    .map((l) => l.trim())
    .filter(Boolean);
  const countries = parts.map(countryOf);
  const home = countries.find((c) => c === "ES" || c === "AE");
  if (home) return { country: home };
  if (!remote) return null;
  const member = countries.find((c) => c !== null && EU.has(c));
  if (member) return { country: member };
  const open = parts.some(
    (p) => EUROPE.test(p) || (ANYWHERE.test(p) && !NORTH_AMERICA.test(p) && !ELSEWHERE.test(p)),
  );
  if (open) return { country: null };
  const bare = parts.length > 0 && parts.every((p) => BARE_REMOTE.test(p));
  return bare && !limitsRegion(text ?? "") ? { country: null } : null;
}

/** True for a location that names a region outside Europe and nothing in it: "Remote, US". */
export const isOutsideEurope = (value: string) =>
  !EUROPE.test(value) && (NORTH_AMERICA.test(value) || ELSEWHERE.test(value));

/** Location strings that say how one works and not where. */
export const isPlaceless = (value: string) =>
  /^(?:hybrid|in[- ]office|on[- ]?site|office|n\/?a|distributed|multiple locations)?$/i.test(
    value.trim(),
  );

/** The city named by a location string, when it names one. */
export function cityOf(location: string): string | null {
  const first = location.split(/[;|•,(]| - | – /)[0]!.trim();
  if (!first || REMOTE.test(first) || EUROPE.test(first) || ANYWHERE.test(first)) return null;
  if (
    /^(?:spain|united kingdom|uk|germany|france|united arab emirates|netherlands)$/i.test(first)
  ) {
    return null;
  }
  return countryOf(first) ? first : null;
}
