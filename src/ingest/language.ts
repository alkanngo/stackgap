/**
 * The language of an ad by its script, or else by the function words of its sentences: the bulk of
 * the text decides, not its opening. Unclear is null.
 */

const WORDS: Record<string, string> = {
  en: "the and to of with you we for is are our will your as be this have",
  sv: "och att för med som på är du vi av till inte eller kommer",
  de: "und der die das mit für wir du sie ist eine einen bei auf deine unsere nicht oder werden im",
  fr: "et le la les des pour vous nous avec est une dans nos votre sur aux ou du",
  es: "y el los las de que para con una por nuestro tu en del se como más",
  pt: "e os das dos que para com uma você nosso não em da do ou mais como são",
  it: "e il di che per con una sono nel della dei gli nostro alla delle sei",
  nl: "en de het een van voor met je wij ons zijn op te bij aan jij ook",
  pl: "i w z na do się oraz jest nie dla od jako będziesz lub naszej nasz",
  da: "og at for med som på er du vi af til ikke eller vores har være",
  no: "og å for med som på er du vi av til ikke eller vår har være",
  fi: "ja on että sekä tai ovat olet meidän sinulla kanssa myös sinun",
  tr: "ve bir için ile bu olarak gibi deneyim olan sahip",
  ro: "și de la cu pentru în este sau vei noastre",
};
const LISTS = Object.entries(WORDS).map(
  ([code, words]) => [code, new Set(words.split(" "))] as const,
);

const SCRIPTS: readonly (readonly [code: string, pattern: RegExp])[] = [
  ["ru", /\p{sc=Cyrillic}/gu],
  ["he", /\p{sc=Hebrew}/gu],
  ["ar", /\p{sc=Arabic}/gu],
  ["th", /\p{sc=Thai}/gu],
];

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

const words = (value: string): string[] => value.toLowerCase().match(/\p{L}+/gu) ?? [];

/** The words of each language's list that `tokens` holds, most first. */
function hits(tokens: readonly string[], lists = LISTS): [string, number][] {
  const found = new Map<string, number>();
  for (const word of tokens) {
    for (const [code, list] of lists) {
      if (list.has(word)) found.set(code, (found.get(code) ?? 0) + 1);
    }
  }
  return [...found].sort((a, b) => b[1] - a[1]);
}

/** The one language ahead with at least `least` words, or null. */
function ahead([best, second]: [string, number][], least: number): string | null {
  return !best || best[1] < least || best[1] === second?.[1] ? null : best[0];
}

/** Words too common across languages to find one by, that still tell English sentences from others. */
const ENGLISH_TOO = ["an", "or", "from", "new", "their", "such", "has", "can"];
/** An English job title, where no function word says so. */
const ENGLISH_TITLE =
  /(?<![\p{L}])(?:experienced|engineer|developer|consultant|manager|analyst|specialist|architect|setup|lead)(?![\p{L}])/iu;

function titleLanguage(title: string, lists: typeof LISTS): string | null {
  const found = ahead(hits(words(title), lists), 1);
  if (found) return found;
  return ENGLISH_TITLE.test(title) && !/[åäöæøéèêàç]/i.test(title) ? "en" : null;
}

/** A sentence's share of the text is its length, so headings and a short opening weigh little. */
const MAJORITY = 0.6;

export function detectLanguage(text: string, title = ""): string | null {
  const sample = text.slice(0, 12000);
  const letters = count(sample, /\p{L}/gu);
  const kana = count(sample, /[\p{sc=Hiragana}\p{sc=Katakana}]/gu);
  const hangul = count(sample, /\p{sc=Hangul}/gu);
  const han = count(sample, /\p{sc=Han}/gu);
  // One such character says about as much as a Latin word, so a fifth of the letters is plenty.
  if (kana + hangul + han > Math.max(20, letters * 0.2)) {
    if (hangul > kana + han) return "ko";
    return kana > (kana + han) * 0.1 ? "ja" : "zh";
  }
  for (const [code, pattern] of SCRIPTS) {
    if (count(sample, pattern) > Math.max(20, letters * 0.5)) {
      return code === "ru" && /[іїєґ]/iu.test(sample) ? "uk" : code;
    }
  }
  const whole = hits(words(sample));
  // Sentences choose among the text's two likeliest languages and English.
  const close = new Set(["en", ...whole.slice(0, 2).map(([code]) => code)]);
  const lists = LISTS.filter(([code]) => close.has(code)).map(
    ([code, list]) =>
      [code, code === "en" ? new Set([...list, ...ENGLISH_TOO]) : list] as (typeof LISTS)[number],
  );
  const votes = new Map<string, number>();
  let voted = 0;
  for (const sentence of sample.split(/(?<=[.!?])\s+|\n+/)) {
    const tokens = words(sentence);
    const code = ahead(hits(tokens, lists), 1);
    if (!code) continue;
    votes.set(code, (votes.get(code) ?? 0) + tokens.length);
    voted += tokens.length;
  }
  const clear = [...votes].find(([, weight]) => weight > MAJORITY * voted);
  const found = ahead(whole, 3);
  if (!found) return null;
  const named = titleLanguage(title, lists);
  // The title decides only for a language that a fair part of the text is in.
  const likely = named !== null && (votes.get(named) ?? 0) >= 0.25 * voted;
  return clear?.[0] ?? (likely ? named : null) ?? found;
}
