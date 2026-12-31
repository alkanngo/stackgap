/** The language of an ad by its script, or else by its function words. Unclear is null. */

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

export function detectLanguage(text: string): string | null {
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
  const found = new Map<string, number>();
  for (const word of sample.toLowerCase().match(/\p{L}+/gu) ?? []) {
    for (const [code, words] of LISTS) {
      if (words.has(word)) found.set(code, (found.get(code) ?? 0) + 1);
    }
  }
  const [best, second] = [...found].sort((a, b) => b[1] - a[1]);
  if (!best || best[1] < 3 || best[1] === second?.[1]) return null;
  return best[0];
}
