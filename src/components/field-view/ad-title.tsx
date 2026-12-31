/** An ad's title as the employer wrote it; one not in English says so beside it (SPEC 11.1). */
import { LanguageTag, languageName } from "@/components/language-tag";

export function AdTitle({ title, language }: { title: string; language?: string | null }) {
  if (!languageName(language)) return title;
  return (
    <>
      <span lang={language!}>{title}</span> <LanguageTag language={language} />
    </>
  );
}
