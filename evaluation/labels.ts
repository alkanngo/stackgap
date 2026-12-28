/** The labellers' file formats (see LABELLING.md) and how they combine into the reference. */
import { z } from "zod";
import { requirementSchema, type Requirement } from "../src/contract";
import { SKILLS_BY_SLUG } from "../src/lib/skills/taxonomy";

const slug = z.string().refine((s) => SKILLS_BY_SLUG.has(s), "slug is not in the taxonomy");

export const labelFileSchema = z.object({
  labeller: z.string().min(1),
  ads: z.record(
    z.string(),
    z
      .array(z.strictObject({ slug, requirement: requirementSchema }))
      .refine((l) => new Set(l.map((s) => s.slug)).size === l.length, "a slug is listed twice"),
  ),
});
export type LabelFile = z.infer<typeof labelFileSchema>;

/** `null` means the adjudicator decided the ad does not ask for the skill. */
export const adjudicationSchema = z.object({
  ads: z.record(z.string(), z.record(slug, requirementSchema.nullable())),
});
export type Adjudication = z.infer<typeof adjudicationSchema>;

/** slug -> requirement for one ad. */
export type Labels = ReadonlyMap<string, Requirement>;

export interface Disagreement {
  id: string;
  slug: string;
  a: Requirement | null;
  b: Requirement | null;
}

export const toLabels = (list: readonly { slug: string; requirement: Requirement }[]): Labels =>
  new Map(list.map((s) => [s.slug, s.requirement]));

export function labelsFor(file: LabelFile, ids: readonly string[]): Map<string, Labels> {
  const extra = Object.keys(file.ads).filter((id) => !ids.includes(id));
  if (extra.length > 0) {
    throw new Error(`labeller ${file.labeller}: not in the sample: ${extra.join(", ")}`);
  }
  return new Map(
    ids.map((id) => {
      const list = file.ads[id];
      // An ad with no skills must be present with an empty list, so nothing is skipped silently.
      if (!list) throw new Error(`labeller ${file.labeller}: ${id} is missing`);
      return [id, toLabels(list)];
    }),
  );
}

export function disagreements(a: Map<string, Labels>, b: Map<string, Labels>): Disagreement[] {
  return [...a].flatMap(([id, left]) => {
    const right = b.get(id) ?? new Map<string, Requirement>();
    return [...new Set([...left.keys(), ...right.keys()])]
      .sort()
      .filter((s) => left.get(s) !== right.get(s))
      .map((s) => ({ id, slug: s, a: left.get(s) ?? null, b: right.get(s) ?? null }));
  });
}

/** Agreed labels stand; every disagreement must have been adjudicated. */
export function reference(
  a: Map<string, Labels>,
  b: Map<string, Labels>,
  adjudication: Adjudication,
): Map<string, Labels> {
  const gold = new Map([...a].map(([id, l]) => [id, new Map(l)]));
  const open: string[] = [];
  for (const d of disagreements(a, b)) {
    const decided = adjudication.ads[d.id]?.[d.slug];
    if (decided === undefined) open.push(`${d.id} ${d.slug}`);
    else if (decided === null) gold.get(d.id)!.delete(d.slug);
    else gold.get(d.id)!.set(d.slug, decided);
  }
  if (open.length > 0) {
    throw new Error(`${open.length} disagreements are not adjudicated: ${open.join(", ")}`);
  }
  return gold;
}
