/** Checks on what is actually stored. Reports where a problem is, never the matched value. */
import type postgres from "postgres";
import { areaOfCountry } from "../lib/regions";
import { cityFits } from "./geo";
import { findContacts } from "./scrub";

/**
 * Deliberately blunter than the scrubber and written apart from it, so that a gap in one shows up
 * in the other: any address, any spelled-out "(at)", any + or 0 prefixed number and the common national forms, and a
 * two-word name after "contact:" (also on the next line) or after a contact role and a colon.
 */
const BLUNT: readonly RegExp[] = [
  /[\p{L}\p{N}._%+-]@[\p{L}\p{N}-]+\.\p{L}{2,}/u,
  /[\p{L}\p{N}]\s?[([{]\s?(?:at|snabel-?a)\s?[)\]}]\s?[\p{L}\p{N}]/iu,
  /(?<![\p{L}\p{N}_/=.-])(?:\+\s?\d{1,3}|0(?:7\d|8|[1-9]\d{1,2}))(?:[ .()–-]{0,3}\d){6,11}(?![\p{L}\p{N}_-])/u,
  // North American, Indian mobile and free-phone numbers written without a +.
  /(?<![\p{L}\p{N}_/=.-])(?:\(\d{3}\) ?|\d{3}[.-])\d{3}[.-]\d{4}(?![\p{L}\p{N}_-])/u,
  /(?<![\p{L}\p{N}_/=.,$€£₹-])(?:[6-9]\d{4} \d{5}(?<!000 \d{2}000)|1[38]00 \d{3} \d{3})(?![\p{L}\p{N}_]|[.,]\d)/u,
  /(?<![\p{L}])(?:[Kk]ontakta|[Kk]ontaktperson(?:er)?|[Cc]ontact(?: [Pp]erson)?|[Rr]ecruiter|[Rr]ekryterare|[Rr]ekryteringsansvarig|[Rr]ekryterande chef|[Kk]onsultchef|[Bb]usiness [Mm]anager|[Hh]iring [Mm]anager)\s*:\s*(?!(?:Data|Cloud|Microsoft|Azure|Google|Amazon|Apache|Our|The) )\p{Lu}\p{Ll}+[ -]\p{Lu}\p{Ll}+/u,
  /(?<![\p{L}])(?:[Kk]ontakta|[Rr]each out to|[Gg]et in touch with|[Pp]rata med)\s+(?!(?:Data|Cloud|Microsoft|Azure|Google|Amazon|Apache|Our|The) )\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+/u,
];
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/**
 * A person named with a role, as in "CEO, First Last". Written apart from the ingest's own rule, as
 * above, and read only in quoted sentences: a job title such as "Founder Associate" is no name.
 */
const WORD = String.raw`(?!(?:Data|Cloud|Microsoft|Azure|Google|Amazon|Apache|Our|The|Head|Chief|Senior|Staff|Engineering|Product|Office|General|Solutions?|Sales|Business|Digital|Global|Vice|Executive|Founder|Associate|Hiring|Manager|Competency|Interviews?|Technical|Team|Talent|Final)\b)\p{Lu}\p{Ll}+`;
const PERSON_ROLE = String.raw`(?:CEO|CTO|CIO|COO|CFO|CPO|[Cc]o-?[Ff]ounder|[Ff]ounder|[Hh]iring [Mm]anager)`;
const PERSONS: readonly RegExp[] = [
  new RegExp(String.raw`(?<![\p{L}])${PERSON_ROLE}\s*[,:]?\s+${WORD} ${WORD}`, "u"),
  new RegExp(
    String.raw`${WORD} ${WORD}\s*[,(–-]\s*(?:(?:our|the) )?${PERSON_ROLE}(?![\p{L}])`,
    "u",
  ),
  new RegExp(
    String.raw`(?<![\p{L}])(?:[Ff]ounded|[Ll]ed|[Mm]entored|[Ss]upervised) by ${WORD} ${WORD}`,
    "u",
  ),
];

export const hasPerson = (value: string): boolean => PERSONS.some((re) => re.test(value));

/**
 * An employer written as a person, "Surname, Firstname": two or three words around one comma, none
 * of them a company's. Written apart from the adapter's rule.
 */
const PERSON_EMPLOYER = /^\p{Lu}[\p{L}'’-]+, \p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?$/u;
const FIRM =
  /(?<![\p{L}])(?:ab|aktiebolag|inc|ltd|llc|gmbh|aps|group|sweden|sverige|filial)(?![\p{L}])/iu;
export const isPersonEmployer = (value: string): boolean =>
  PERSON_EMPLOYER.test(value) && !FIRM.test(value);

export function hasContact(value: string): boolean {
  const text = value.replace(UUID, " ");
  return findContacts(text).length > 0 || BLUNT.some((re) => re.test(text));
}

/** Every string inside a JSON value, keys included. */
/** Every key and string of a value; with `adIds`, an `id` that is a posting number is left out. */
function strings(value: unknown, adIds = false): string[] {
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    adIds && key === "id" && typeof inner === "string" && SOURCE_ID.test(inner)
      ? [key]
      : [key, ...strings(inner, adIds)],
  );
}

export interface Scan {
  columns: number;
  values: number;
  /** `table.column` to the number of values holding contact details or a named person. */
  violations: Record<string, number>;
}

/** A posting number as a source assigns it, alone or behind its source; not a phone number. */
const SOURCE_ID = /^(?:(?:platsbanken|greenhouse|ashby|lever):)?\d+$/;
const ID_COLUMNS = new Set(["id", "ad_id", "external_id"]);

/** Reads every text and JSON column of every table in the public schema. */
export async function scanForContacts(sql: postgres.Sql): Promise<Scan> {
  const columns = await sql<{ table: string; column: string }[]>`
    select c.table_name as table, c.column_name as column
    from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'character varying', 'character', 'json', 'jsonb', 'ARRAY')
    order by 1, 2`;
  const scan: Scan = { columns: columns.length, values: 0, violations: {} };
  for (const { table, column } of columns) {
    const query = sql<{ value: unknown }[]>`
      select ${sql(column)} as value from ${sql(table)} where ${sql(column)} is not null`;
    const identifier = ID_COLUMNS.has(column);
    // a report names its ads by their ids
    const adIds = table === "reports" && column === "payload";
    await query.cursor(1000, (rows) => {
      for (const { value } of rows) {
        scan.values++;
        if (identifier && typeof value === "string" && SOURCE_ID.test(value)) continue;
        const quoted = column === "snippet" && typeof value === "string" && hasPerson(value);
        const named = column === "company" && typeof value === "string" && isPersonEmployer(value);
        if (quoted || named || strings(value, adIds).some(hasContact)) {
          const key = `${table}.${column}`;
          scan.violations[key] = (scan.violations[key] ?? 0) + 1;
        }
      }
    });
  }
  return scan;
}

export async function duplicates(sql: postgres.Sql) {
  const [row] = await sql<{ external: number; id: number }[]>`
    select
      (select count(*)::int from (
        select 1 from ads group by source, external_id having count(*) > 1) d) as external,
      (select count(*)::int from (select 1 from ads group by id having count(*) > 1) d) as id`;
  return row!;
}

/** Open at the source and closed ads per source, with the rows of each in the live set. */
export async function adsBySource(sql: postgres.Sql) {
  return sql<{ source: string; open: number; live: number; closed: number; boards: number }[]>`
    select a.source::text,
      (count(*) filter (where a.closed_at is null))::int as open,
      count(l.ad_id)::int as live,
      (count(*) filter (where a.closed_at is not null))::int as closed,
      (count(distinct a.board) filter (where a.closed_at is null))::int as boards
    from ads a left join live_ads l on l.ad_id = a.id group by 1 order by 1`;
}

/** Stored places whose city or area cannot go with their country. */
export async function misplaced(sql: postgres.Sql) {
  const rows = await sql<
    { city: string | null; country: string; area: string | null; ads: number }[]
  >`
    select p->>'city' as city, p->>'country' as country, p->>'area' as area, count(*)::int as ads
    from ads, jsonb_array_elements(locations) as p
    where source <> 'platsbanken' and p->>'country' is not null group by 1, 2, 3`;
  return rows.filter(
    (row) =>
      row.area !== areaOfCountry(row.country) ||
      (row.city !== null && !cityFits(row.city, row.country)),
  );
}

/** Boards whose most recent run failed. */
export async function failedBoards(sql: postgres.Sql) {
  return sql<{ source: string; board: string }[]>`
    select source::text, board from (
      select distinct on (source, board) source, board, status from ingest_runs
      order by source, board, started_at desc, id desc) latest
    where status = 'failed'`;
}
