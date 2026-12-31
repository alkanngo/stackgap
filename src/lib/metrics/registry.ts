/**
 * Every number shown in the UI has an entry here; /methods lists them with their SQL. Each query
 * returns at most one row with one column, `value`. Numbers that do not come from the database
 * name the committed file they are read from instead.
 *
 * The match SQL is written from SPEC section 2 on its own, not shared with src/lib/match or the
 * job list, so that it is an independent check of both. A test holds them together.
 */
import { z } from "zod";
import { MIN_SKILLS_FOR_SCORE, type MetricDefinition } from "../../contract";
import { PARAMETERISED } from "./parameterised";
import { inRegion, liveRegion } from "./region";

export type SqlMetric = MetricDefinition & { kind: "sql" };
export type FileMetric = MetricDefinition & { kind: "file"; file: string; key: string };
export type Metric = SqlMetric | FileMetric;

/** Written by the extraction evaluation; absent until it has been run. */
export const QUALITY_FILE = "data/quality/extraction.json";

function fromSql(id: string, label: string, description: string, sql: string): SqlMetric {
  return { kind: "sql", id, label, description, sql };
}

function fromQualityFile(id: string, label: string, key: string, description: string): FileMetric {
  const sql = `-- Not a database query: "${key}" in ${QUALITY_FILE}, committed to the repository.`;
  return { kind: "file", id, label, description, sql, file: QUALITY_FILE, key };
}

/** A number of live ads, of one region or, with none given, of every one. */
function ofLive(id: string, label: string, description: string, sql: string): SqlMetric {
  return {
    ...fromSql(id, label, description, sql),
    params: z.object({ region: liveRegion }),
  };
}

const liveBySource = (source: string, name: string) =>
  ofLive(
    `ads.live.${source}`,
    `Live ads from ${name}`,
    `Live ads read from ${name}. An ad merged from several postings counts for the newest one.`,
    `select count(*)::int as value
from live_ads l
join ads a on a.id = l.ad_id
where a.source = '${source}' and ${inRegion(1)}`,
  );

/** How many tracked skills the live ad under the alias `l` names. */
const NAMED = "(select count(*) from ad_skills k where k.ad_id = l.ad_id)";

export const METRICS: readonly Metric[] = [
  ofLive(
    "ads.live",
    "Live ads",
    "The ads the site shows: published in the window before the last ingest and still open then. " +
      "One ad posted in several places counts once.",
    `select count(*)::int as value from live_ads l where ${inRegion(1)}`,
  ),
  liveBySource("platsbanken", "Platsbanken"),
  liveBySource("greenhouse", "Greenhouse boards"),
  liveBySource("ashby", "Ashby boards"),
  liveBySource("lever", "Lever boards"),
  fromSql(
    "ads.live.outside",
    "Live ads outside the named regions",
    "Live ads with no place in North America, Europe or Asia-Pacific: elsewhere or not stated.",
    `select count(*)::int as value
from live_ads
where not regions && array['north-america', 'europe', 'sweden', 'asia-pacific']`,
  ),
  fromSql(
    "live.window.days",
    "Days of the window",
    "Live ads were published in this many days before the last ingest.",
    "select days as value from live_window where id = 1",
  ),
  ofLive(
    "ads.scored",
    "Ads with a score",
    `Live ads that name at least ${MIN_SKILLS_FOR_SCORE} tracked skills.`,
    `select count(*)::int as value
from live_ads l
where ${NAMED} >= ${MIN_SKILLS_FOR_SCORE} and ${inRegion(1)}`,
  ),
  ofLive(
    "ads.unscored",
    "Ads without a score",
    `Live ads that name fewer than ${MIN_SKILLS_FOR_SCORE} tracked skills.`,
    `select count(*)::int as value
from live_ads l
where ${NAMED} < ${MIN_SKILLS_FOR_SCORE} and ${inRegion(1)}`,
  ),
  ofLive(
    "companies.live",
    "Companies",
    "Distinct company names on live ads, ignoring letter case.",
    `select count(distinct lower(a.company))::int as value
from live_ads l
join ads a on a.id = l.ad_id
where ${inRegion(1)}`,
  ),
  ofLive(
    "boards.live",
    "Company job boards",
    "Greenhouse, Ashby and Lever boards with at least one live ad.",
    `select count(distinct (a.source, a.board))::int as value
from live_ads l
join ads a on a.id = l.ad_id
where a.source in ('greenhouse', 'ashby', 'lever') and ${inRegion(1)}`,
  ),
  fromSql(
    "skills.tracked",
    "Skills tracked",
    "Skills in the taxonomy that ad texts are searched for.",
    "select count(*)::int as value from skills",
  ),
  fromSql(
    "ingest.last",
    "Last ingest",
    "When the newest successful or partly successful ingest finished.",
    `select to_char(max(finished_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as value
from ingest_runs
where status in ('ok', 'partial')`,
  ),
  fromSql(
    "trends.months",
    "Months of history",
    "Calendar months with aggregated history, not counting gaps.",
    "select count(*)::int as value from trend_totals where status <> 'gap'",
  ),
  fromSql(
    "trends.ads",
    "Historical ads analysed",
    "Distinct ads behind the monthly history, not counting gap months.",
    "select coalesce(sum(total_ads), 0)::int as value from trend_totals where status <> 'gap'",
  ),
  fromQualityFile(
    "quality.precision",
    "Extraction precision",
    "precision",
    "Share of extracted skills that the labelled sample confirms.",
  ),
  fromQualityFile(
    "quality.recall",
    "Extraction recall",
    "recall",
    "Share of the labelled sample's skills that the extractor found.",
  ),
  ...PARAMETERISED,
];
