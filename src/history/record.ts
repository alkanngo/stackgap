/**
 * One line of a historical file. Three shapes exist:
 *  - 2016-2019: `occupation.legacy_ams_taxonomy_id` only, field and concept ids null.
 *    2016 has no ad id at all.
 *  - 2020-2022 (and part of 2026): `occupation_field` is an object with a concept id.
 *  - 2023 onwards: `occupation_field` and `occupation` are lists.
 */
import { createHash } from "node:crypto";
import { scrubTitle } from "../ingest/scrub";
import { scrubContacts } from "./scrub";
import { IT_FIELD, type OccupationSet } from "./taxonomy";

/** What the local cache holds, and nothing more. */
export interface CachedAd {
  id: string;
  publicationMonth: string;
  title: string;
  text: string;
  /** Employer name: the extractor ignores a vendor's own product names. */
  company: string;
}

export interface ParsedAd extends CachedAd {
  publicationDate: string;
  /** Whether the ad's own field label, and its occupation name, put it in Data/IT. */
  byField: boolean | null;
  byOccupation: boolean | null;
}

type Concept = { concept_id?: unknown; legacy_ams_taxonomy_id?: unknown };
export interface RawAd {
  id?: unknown;
  headline?: unknown;
  publication_date?: unknown;
  occupation_field?: Concept | Concept[] | null;
  occupation?: Concept | Concept[] | null;
  employer?: { name?: unknown } | null;
  workplace_address?: unknown;
  description?: { text?: unknown; text_formatted?: unknown } | null;
}

const LEGACY_OCCUPATION =
  /"occupation"\s*:\s*\[?\s*\{[^{}]*?"legacy_ams_taxonomy_id"\s*:\s*"?(\d+)/;
const OCCUPATION_CONCEPT = /"occupation"\s*:\s*\[?\s*\{[^{}]*?"concept_id"\s*:\s*"([^"]+)"/;
const FIELD_CONCEPT = /"occupation_field"\s*:\s*\[?\s*\{[^{}]*?"concept_id"\s*:\s*"([^"]+)"/;
const PUBLICATION_MONTH = /"publication_date"\s*:\s*"(\d{4}-\d{2})/;

/** Cheap test run before JSON.parse: could this line be a Data/IT ad? */
export function mayBeIt(line: string, it: OccupationSet): boolean {
  if (line.includes(IT_FIELD)) return true;
  const legacy = LEGACY_OCCUPATION.exec(line)?.[1];
  if (legacy !== undefined && it.legacyIds.has(legacy)) return true;
  const concept = OCCUPATION_CONCEPT.exec(line)?.[1];
  return concept !== undefined && it.conceptIds.has(concept);
}

/** Month and whether any classification exists, read without parsing, for every line. */
export function lineSummary(line: string): { month: string | null; classified: boolean } {
  return {
    month: PUBLICATION_MONTH.exec(line)?.[1] ?? null,
    classified:
      FIELD_CONCEPT.test(line) || OCCUPATION_CONCEPT.test(line) || LEGACY_OCCUPATION.test(line),
  };
}

const list = (v: Concept | Concept[] | null | undefined): Concept[] =>
  v == null ? [] : Array.isArray(v) ? v : [v];
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

function classify(raw: RawAd, it: OccupationSet) {
  const fields = list(raw.occupation_field)
    .map((c) => str(c.concept_id))
    .filter(Boolean);
  const names = list(raw.occupation).filter((c) => c.concept_id || c.legacy_ams_taxonomy_id);
  const byField = fields.length > 0 ? fields.includes(IT_FIELD) : null;
  const byOccupation =
    names.length > 0
      ? names.some(
          (c) =>
            it.conceptIds.has(str(c.concept_id)) || it.legacyIds.has(str(c.legacy_ams_taxonomy_id)),
        )
      : null;
  return { byField, byOccupation };
}

/** The ad's own field label decides; only where there is none does the occupation name. */
export function parseAd(raw: RawAd, it: OccupationSet): ParsedAd | null {
  const { byField, byOccupation } = classify(raw, it);
  if (!(byField ?? byOccupation)) return null;
  const publicationDate = /^\d{4}-\d{2}-\d{2}/.exec(str(raw.publication_date))?.[0];
  if (!publicationDate) return null;
  const title = str(raw.headline);
  const body = str(raw.description?.text) || stripHtml(str(raw.description?.text_formatted));
  return {
    id:
      str(raw.id) ||
      contentId(
        publicationDate,
        title,
        str(raw.employer?.name),
        JSON.stringify(raw.workplace_address ?? null),
        JSON.stringify(raw.occupation ?? null),
        body,
      ),
    publicationDate,
    publicationMonth: publicationDate.slice(0, 7),
    title: scrubTitle(title),
    company: str(raw.employer?.name).trim(),
    text: scrubContacts(body).trim(),
    byField,
    byOccupation,
  };
}

const stripHtml = (html: string) =>
  html.replace(/<(?:br|\/p|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");

/** 2016 has no ad id: same date, headline, employer, place, occupation and text is one ad. */
function contentId(...parts: string[]): string {
  return `h:${createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 24)}`;
}
