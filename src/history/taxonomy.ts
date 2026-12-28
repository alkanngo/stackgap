/**
 * Occupation names that belong to the Data/IT occupation field.
 *
 * The 2016-2019 files carry no occupation field, only the legacy id of the occupation
 * name, so membership is derived from the JobTech taxonomy. The result is committed
 * (it-occupations.json) so that a rerun does not depend on the taxonomy changing.
 */
import snapshot from "./it-occupations.json";

export const IT_FIELD = "apaJ_2ja_LuF";
export const TAXONOMY_URL = "https://taxonomy.api.jobtechdev.se/v1/taxonomy/graphql";
export const TAXONOMY_QUERY = `{concepts(type:"occupation-name",include_deprecated:true,version:"latest"){
id deprecated_legacy_id broader(type:"ssyk-level-4"){broader(type:"occupation-field"){id}}
replaced_by{broader(type:"ssyk-level-4"){broader(type:"occupation-field"){id}}}}}`;

export interface OccupationSet {
  conceptIds: ReadonlySet<string>;
  legacyIds: ReadonlySet<string>;
}

type Broader = { broader?: { broader?: { id: string }[] | null }[] | null };
export interface TaxonomyConcept extends Broader {
  id: string;
  deprecated_legacy_id?: string | null;
  replaced_by?: Broader[] | null;
}

const fieldsOf = (c: Broader) =>
  (c.broader ?? []).flatMap((b) => (b.broader ?? []).map((field) => field.id));

/** A concept without a parent of its own (deprecated) inherits its replacement's. */
export function itOccupationsFrom(concepts: TaxonomyConcept[]) {
  const conceptIds: string[] = [];
  const legacyIds: string[] = [];
  for (const concept of concepts) {
    const own = fieldsOf(concept);
    const fields = own.length > 0 ? own : (concept.replaced_by ?? []).flatMap(fieldsOf);
    if (!fields.includes(IT_FIELD)) continue;
    conceptIds.push(concept.id);
    if (concept.deprecated_legacy_id) legacyIds.push(concept.deprecated_legacy_id);
  }
  return {
    conceptIds: conceptIds.sort(),
    legacyIds: legacyIds.sort((a, b) => Number(a) - Number(b)),
  };
}

export const IT_OCCUPATIONS: OccupationSet = {
  conceptIds: new Set(snapshot.conceptIds),
  legacyIds: new Set(snapshot.legacyIds),
};
