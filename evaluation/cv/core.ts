/** The pure parts of the CV evaluation: the file formats (LABELLING.md), the checks and the scores. */
import { z } from "zod";
import { SKILLS_BY_SLUG } from "../../src/lib/skills/taxonomy";
import { toLabels, type Labels } from "../labels";
import { presence, prf, wilson, type Counts } from "../metrics";

const slug = z.string().refine((s) => SKILLS_BY_SLUG.has(s), "slug is not in the taxonomy");
const unique = (list: readonly { slug: string }[]) =>
  new Set(list.map((item) => item.slug)).size === list.length;

export const manifestSchema = z.object({
  cvs: z.array(z.object({ id: z.string(), language: z.enum(["sv", "en"]), producer: z.string() })),
});
export type Cv = z.infer<typeof manifestSchema>["cvs"][number];

export const labelFileSchema = z.object({
  labeller: z.string().min(1),
  cvs: z.record(
    z.string(),
    z
      .array(z.strictObject({ slug, evidence: z.string().min(1) }))
      .refine(unique, "a slug is listed twice"),
  ),
});
export type LabelFile = z.infer<typeof labelFileSchema>;

export const adjudicationSchema = z.object({
  cvs: z.record(
    z.string(),
    z
      .array(z.strictObject({ slug, counts: z.boolean(), reason: z.string().min(1) }))
      .refine(unique, "a slug is decided twice"),
  ),
});
export type Adjudication = z.infer<typeof adjudicationSchema>;

/** White space and soft hyphens do not count; ligatures and the like are spelled out. */
const squeeze = (text: string) => text.normalize("NFKC").replace(/[\s\u00ad]/g, "");

/** A label file must list the CVs of the set, all of them and no other. */
export function setFaults(file: LabelFile, ids: readonly string[]): string[] {
  const who = `labeller ${file.labeller}`;
  // A CV with no skills must be present with an empty list, so nothing is skipped silently.
  return [
    ...Object.keys(file.cvs)
      .filter((id) => !ids.includes(id))
      .map((id) => `${who}: ${id} is not a CV of the set`),
    ...ids.filter((id) => !file.cvs[id]).map((id) => `${who}: ${id} is missing`),
  ];
}

/**
 * Every fault of a label file against the CVs' texts; empty when there is none. The texts are the
 * ones the labellers copied from (pdftotext), not the site's reading, which is what is scored.
 */
export function labelFaults(
  file: LabelFile,
  ids: readonly string[],
  texts: ReadonlyMap<string, string>,
): string[] {
  return setFaults(file, ids).concat(
    ids.flatMap((id) => {
      const list = file.cvs[id];
      if (!list) return [];
      const text = texts.get(id);
      if (text === undefined) return [`${id}: there is no text to check the evidence in`];
      const whole = squeeze(text);
      return list
        .filter((label) => !whole.includes(squeeze(label.evidence)))
        .map(
          (label) =>
            `labeller ${file.labeller}: ${id} ${label.slug}: the evidence is not in the text`,
        );
    }),
  );
}

export interface Disagreement {
  cv: string;
  slug: string;
  markedBy: string;
  evidence: string;
}

export function disagreements(a: LabelFile, b: LabelFile, ids: readonly string[]): Disagreement[] {
  const only = (from: LabelFile, other: LabelFile, cv: string) => {
    const theirs = new Set((other.cvs[cv] ?? []).map((l) => l.slug));
    return (from.cvs[cv] ?? [])
      .filter((l) => !theirs.has(l.slug))
      .map((l) => ({ cv, slug: l.slug, markedBy: from.labeller, evidence: l.evidence }));
  };
  return ids.flatMap((cv) =>
    [...only(a, b, cv), ...only(b, a, cv)].sort((x, y) => x.slug.localeCompare(y.slug)),
  );
}

/** slug -> evidence for each CV: what both marked, and what the adjudicator let count. */
export function reference(
  a: LabelFile,
  b: LabelFile,
  adjudication: Adjudication,
  ids: readonly string[],
): Map<string, Map<string, string>> {
  const gold = new Map(
    ids.map((id) => [id, new Map((a.cvs[id] ?? []).map((l) => [l.slug, l.evidence]))]),
  );
  const open = new Map(disagreements(a, b, ids).map((d) => [`${d.cv} ${d.slug}`, d]));
  for (const [cv, decisions] of Object.entries(adjudication.cvs)) {
    for (const decision of decisions) {
      const key = `${cv} ${decision.slug}`;
      const disagreement = open.get(key);
      if (!disagreement) throw new Error(`adjudicated, but not disagreed on: ${key}`);
      open.delete(key);
      if (decision.counts) gold.get(cv)!.set(decision.slug, disagreement.evidence);
      else gold.get(cv)!.delete(decision.slug);
    }
  }
  if (open.size > 0) {
    throw new Error(
      `${open.size} disagreements are not adjudicated: ${[...open.keys()].join(", ")}`,
    );
  }
  return gold;
}

// The shared measures compare requirement classes too; a CV has none.
const asLabels = (slugs: Iterable<string>): Labels =>
  toLabels([...slugs].map((s) => ({ slug: s, requirement: "unknown" as const })));

const asMap = (cvs: ReadonlyMap<string, Iterable<string>>) =>
  new Map([...cvs].map(([id, slugs]) => [id, asLabels(slugs)]));

const sum = (rows: readonly Counts[]) =>
  rows.reduce((a, b) => ({ tp: a.tp + b.tp, fp: a.fp + b.fp, fn: a.fn + b.fn }), {
    tp: 0,
    fp: 0,
    fn: 0,
  });

/** The file the app reads: data/quality/cv-extraction.json. */
export function report(input: {
  cvs: readonly Cv[];
  a: LabelFile;
  b: LabelFile;
  adjudication: Adjudication;
  predicted: ReadonlyMap<string, readonly string[]>;
  extractorVersion: number;
  date: string;
}) {
  const ids = input.cvs.map((cv) => cv.id);
  const gold = reference(input.a, input.b, input.adjudication, ids);
  for (const id of ids) {
    if (!input.predicted.has(id)) throw new Error(`${id}: nothing was read`);
  }
  const predicted = new Map(ids.map((id) => [id, new Set(input.predicted.get(id)!)]));
  const marked = (file: LabelFile) =>
    asMap(new Map(ids.map((id) => [id, (file.cvs[id] ?? []).map((l) => l.slug)])));

  const perCv = input.cvs.map((cv) => {
    const expected = gold.get(cv.id)!;
    const found = predicted.get(cv.id)!;
    const tp = [...found].filter((s) => expected.has(s)).length;
    return {
      id: cv.id,
      language: cv.language,
      ...prf({ tp, fp: found.size - tp, fn: expected.size - tp }),
    };
  });
  const total = prf(sum(perCv));
  const language = (code: Cv["language"]) => {
    const rows = perCv.filter((row) => row.language === code);
    return { n: rows.length, ...prf(sum(rows)) };
  };

  return {
    ...total,
    precisionInterval: wilson(total.tp, total.tp + total.fp),
    recallInterval: wilson(total.tp, total.tp + total.fn),
    n: ids.length,
    languages: { sv: language("sv"), en: language("en") },
    cvs: perCv,
    agreement: presence(marked(input.a), marked(input.b)).micro.f1,
    extractorVersion: input.extractorVersion,
    date: input.date,
    labelledBy: "AI",
    labellers: "two AI labellers working blind, and an adjudicator",
    caveats: [
      "AI-labelled: no person has checked the labels.",
      "The CVs are invented. Real CVs will differ.",
      `A small sample: ${ids.length} CVs.`,
    ],
    falsePositives: ids.flatMap((cv) =>
      [...predicted.get(cv)!]
        .filter((s) => !gold.get(cv)!.has(s))
        .sort()
        .map((s) => ({ cv, slug: s })),
    ),
    misses: ids.flatMap((cv) =>
      [...gold.get(cv)!]
        .filter(([s]) => !predicted.get(cv)!.has(s))
        .sort(([x], [y]) => x.localeCompare(y))
        .map(([s, evidence]) => ({ cv, slug: s, evidence })),
    ),
  };
}
