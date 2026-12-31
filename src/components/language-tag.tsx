/** Says that an ad is not in English (SPEC 11.1). An ad whose language is unknown gets no tag. */
const languages = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

export function languageName(code: string | null | undefined): string | null {
  if (!code || code === "en") return null;
  try {
    return languages.of(code) ?? null;
  } catch {
    return null;
  }
}

export function LanguageTag({ language }: { language: string | null | undefined }) {
  const name = languageName(language);
  if (!name) return null;
  return (
    <span
      data-language-tag
      data-number-source="ad language"
      className="inline-block rounded-control border border-edge px-1 align-middle text-xs leading-snug font-medium whitespace-nowrap text-ink-2"
    >
      <span className="sr-only">In </span>
      {name}
    </span>
  );
}
