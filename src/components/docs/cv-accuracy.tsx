/**
 * The accuracy of the CV import on /methods, read from the file evaluation/cv/score.ts writes. It
 * is measured on invented CVs, which the words here must keep saying.
 */
import { join } from "node:path";
import { z } from "zod";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import { NOT_MEASURED } from "./evaluation";
import { Entry, Ledger } from "./layout";
import { readJson } from "./quality";
import { Fixed, formatDay, percent, Range } from "./values";

export const CV_QUALITY_FILE = "data/quality/cv-extraction.json";

const share = z.number().min(0).max(1).nullable();
const interval = z.object({ low: z.number(), high: z.number() }).nullable();
const count = z.number().int().nonnegative();
const language = z.object({ n: count, precision: share, recall: share });
const slugIn = z.object({ cv: z.string(), slug: z.string() });

export const cvQualitySchema = z.object({
  precision: share,
  recall: share,
  precisionInterval: interval,
  recallInterval: interval,
  n: count,
  languages: z.object({ sv: language, en: language }),
  agreement: share,
  disagreements: count,
  extractorVersion: z.number().int(),
  date: z.string(),
  falsePositives: z.array(slugIn),
  misses: z.array(slugIn),
  /** The score of the import as it first was, before it was changed. */
  first: z.object({ precision: share, recall: share }).optional(),
});
export type CvQuality = z.infer<typeof cvQualitySchema>;

/** Null while the CVs have not been scored. */
export const readCvQuality = (root: string = process.cwd()) =>
  readJson(join(/* turbopackIgnore: true */ root, CV_QUALITY_FILE), cvQualitySchema);

const NAMED = 5;

/** The skills that stand most often in the list, with the number of CVs for each. */
function Commonest({ list }: { list: CvQuality["misses"] }) {
  const counts = new Map<string, number>();
  for (const { slug } of list) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  const named = [...counts]
    .map(([slug, cvs]) => ({ name: SKILLS_BY_SLUG.get(slug)?.name ?? slug, cvs }))
    .sort((a, b) => b.cvs - a.cvs || a.name.localeCompare(b.name))
    .slice(0, NAMED);
  if (named.length === 0) return <>None in these CVs.</>;
  return (
    <span data-number-source={CV_QUALITY_FILE}>
      {named.map((s) => `${s.name} (${s.cvs} ${s.cvs === 1 ? "CV" : "CVs"})`).join(", ")}.
    </span>
  );
}

/** Whether the figures differ from the first ones, as printed. */
const moved = (first: CvQuality["first"], now: CvQuality) =>
  !!first &&
  (["precision", "recall"] as const).some(
    (key) => first[key] != null && now[key] != null && percent(first[key]) !== percent(now[key]),
  );

export function CvAccuracy({ quality }: { quality: CvQuality | null }) {
  const fixed = (children: React.ReactNode) => <Fixed source={CV_QUALITY_FILE}>{children}</Fixed>;
  const measured = (value: number | null | undefined) =>
    value == null ? NOT_MEASURED : fixed(percent(value));

  return (
    <div data-testid="cv-accuracy" className="space-y-6">
      <h3 className="pt-4 font-semibold text-ink">On CVs</h3>
      <p>
        The CV import is measured on its own, on <strong>invented CVs</strong>, not on anyone&apos;s
        real one.{" "}
        {quality ? (
          <>
            There are {fixed(quality.n)}, {fixed(quality.languages.sv.n)} in Swedish and{" "}
            {fixed(quality.languages.en.n)} in English.
          </>
        ) : (
          "It has not been scored yet, so no figure is given here."
        )}
      </p>
      {quality && (
        <>
          <p>
            <strong>
              The CVs were written by AI with skill names spelled out as the skill list knows them,
              so a real CV will likely score lower.
            </strong>
          </p>
          {moved(quality.first, quality) && (
            <p>
              The import was changed after its first score, which was{" "}
              {measured(quality.first?.precision)} precision and {measured(quality.first?.recall)}{" "}
              recall; it is now {measured(quality.precision)} and {measured(quality.recall)}.
            </p>
          )}
          <p>
            The figures are <strong>AI-labelled</strong>: two labellers marked each CV without
            seeing what the import found or each other&apos;s labels. They disagreed on{" "}
            {fixed(quality.disagreements)} {quality.disagreements === 1 ? "skill" : "skills"}, which
            a third pass settled. Both labellers are the same kind of AI model and may share errors.
            No person has checked the labels, and {fixed(quality.n)} CVs are few.
          </p>
        </>
      )}
      <Ledger>
        <Entry term="Precision on CVs" value={measured(quality?.precision)}>
          Of the skills found, how many are in the labels.
          {quality && fixed(<Range range={quality.precisionInterval} />)}
        </Entry>
        <Entry term="Recall on CVs" value={measured(quality?.recall)}>
          Of the skills in the labels, how many are found.
          {quality && fixed(<Range range={quality.recallInterval} />)}
        </Entry>
        {quality && (
          <>
            {(["sv", "en"] as const).map((code) => (
              <Entry
                key={code}
                term={code === "sv" ? "Swedish CVs" : "English CVs"}
                value={measured(quality.languages[code].precision)}
              >
                Precision. Recall {measured(quality.languages[code].recall)}.
              </Entry>
            ))}
            <Entry term="The two labellers agreed" value={measured(quality.agreement)}>
              F1 on the skills of each CV, before they were settled. This overstates how reliable
              the labels are.
            </Entry>
            <Entry term="Most often missed" words value="In the labels, not found">
              <Commonest list={quality.misses} />
            </Entry>
            <Entry term="Most often wrong" words value="Found, not in the labels">
              <Commonest list={quality.falsePositives} />
            </Entry>
          </>
        )}
      </Ledger>
      {quality && (
        <p className="text-sm text-ink-3">
          Scored on {fixed(formatDay(quality.date))}. The CVs, the labelling instructions and the
          labels are in <code>evaluation/cv/</code>.
          {quality.extractorVersion !== EXTRACTOR_VERSION &&
            " These figures were measured with an older version of the extractor than the one now in use."}
        </p>
      )}
    </div>
  );
}
