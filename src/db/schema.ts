import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  INGEST_STATUSES,
  REQUIREMENTS,
  SKILL_CATEGORIES,
  SOURCES,
  TREND_STATUSES,
  WORKPLACES,
  type AdLocation,
  type LiveLocation,
  type StoredReport,
} from "../contract";

export const sourceEnum = pgEnum("source", SOURCES);
export const workplaceEnum = pgEnum("workplace", WORKPLACES);
export const requirementEnum = pgEnum("requirement", REQUIREMENTS);
export const skillCategoryEnum = pgEnum("skill_category", SKILL_CATEGORIES);
export const ingestStatusEnum = pgEnum("ingest_status", INGEST_STATUSES);
export const trendStatusEnum = pgEnum("trend_status", TREND_STATUSES);

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const skills = pgTable("skills", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  category: skillCategoryEnum("category").notNull(),
});

export const ads = pgTable(
  "ads",
  {
    /** `source:externalId` */
    id: text("id").primaryKey(),
    source: sourceEnum("source").notNull(),
    externalId: text("external_id").notNull(),
    board: text("board").notNull(),
    title: text("title").notNull(),
    company: text("company").notNull(),
    city: text("city"),
    region: text("region"),
    country: text("country"),
    /** Every place of the ad, the main one first. */
    locations: jsonb("locations").$type<AdLocation[]>().notNull().default([]),
    workplace: workplaceEnum("workplace").notNull().default("unknown"),
    language: text("language"),
    url: text("url").notNull(),
    publishedAt: instant("published_at"),
    firstSeenAt: instant("first_seen_at").notNull().defaultNow(),
    lastSeenAt: instant("last_seen_at").notNull().defaultNow(),
    closedAt: instant("closed_at"),
    contentHash: text("content_hash").notNull(),
    extractorVersion: integer("extractor_version").notNull(),
    /** Hash of the normalised description; equal for identical reposts. */
    textHash: text("text_hash"),
  },
  (t) => [
    check("ads_id_matches", sql`${t.id} = ${t.source}::text || ':' || ${t.externalId}`),
    // NEWEST sort and keyset pagination over live ads.
    index("ads_live_newest_idx")
      .on(t.publishedAt.desc().nullsLast(), t.id)
      .where(sql`${t.closedAt} is null`),
    // Closing ads missing from a complete fetch.
    index("ads_live_board_idx")
      .on(t.source, t.board)
      .where(sql`${t.closedAt} is null`),
    index("ads_live_country_idx")
      .on(t.country)
      .where(sql`${t.closedAt} is null`),
    index("ads_live_workplace_idx")
      .on(t.workplace)
      .where(sql`${t.closedAt} is null`),
    // Finding reposts among live ads.
    index("ads_live_text_hash_idx")
      .on(t.textHash)
      .where(sql`${t.closedAt} is null`),
    // Free text filter `q`.
    index("ads_title_trgm_idx").using("gin", t.title.op("gin_trgm_ops")),
    index("ads_company_trgm_idx").using("gin", t.company.op("gin_trgm_ops")),
  ],
);

/** Exactly the ads the site shows; rebuilt by `refreshLiveSet` after every ingest. */
export const liveAds = pgTable(
  "live_ads",
  {
    adId: text("ad_id")
      .primaryKey()
      .references(() => ads.id, { onDelete: "cascade" }),
    /** The places of all merged copies, each with its own link. */
    locations: jsonb("locations").$type<LiveLocation[]>().notNull(),
    /** Values of `LIVE_REGIONS`. */
    regions: text("regions").array().notNull(),
    workplace: workplaceEnum("workplace").notNull(),
    /** Ads merged into this one, itself included. */
    copies: integer("copies").notNull(),
  },
  (t) => [index("live_ads_regions_idx").using("gin", t.regions)],
);

/** One row: how `live_ads` was made. */
export const liveWindow = pgTable(
  "live_window",
  {
    id: integer("id").primaryKey().default(1),
    days: integer("days").notNull(),
    since: instant("since").notNull(),
    until: instant("until").notNull(),
    ads: integer("ads").notNull(),
    computedAt: instant("computed_at").notNull(),
  },
  (t) => [check("live_window_one_row", sql`${t.id} = 1`)],
);

export const adSkills = pgTable(
  "ad_skills",
  {
    adId: text("ad_id")
      .notNull()
      .references(() => ads.id, { onDelete: "cascade" }),
    skillSlug: text("skill_slug")
      .notNull()
      .references(() => skills.slug),
    requirement: requirementEnum("requirement").notNull(),
    snippet: text("snippet").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.adId, t.skillSlug] }),
    index("ad_skills_skill_idx").on(t.skillSlug, t.adId),
  ],
);

export const ingestRuns = pgTable(
  "ingest_runs",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    source: sourceEnum("source").notNull(),
    board: text("board").notNull(),
    startedAt: instant("started_at").notNull(),
    finishedAt: instant("finished_at"),
    status: ingestStatusEnum("status").notNull(),
    apiTotal: integer("api_total"),
    fetched: integer("fetched").notNull().default(0),
    inserted: integer("inserted").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    closed: integer("closed").notNull().default(0),
    error: text("error"),
    /** "full" or "stream" for a Platsbanken run that succeeded; the next run starts from it. */
    mode: text("mode"),
  },
  (t) => [index("ingest_runs_board_idx").on(t.source, t.board, t.startedAt.desc())],
);

export const savedAds = pgTable(
  "saved_ads",
  {
    visitorId: uuid("visitor_id").notNull(),
    adId: text("ad_id")
      .notNull()
      .references(() => ads.id, { onDelete: "cascade" }),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.visitorId, t.adId] }),
    index("saved_ads_recent_idx").on(t.visitorId, t.createdAt.desc()),
  ],
);

export const reports = pgTable("reports", {
  /** nanoid */
  id: text("id").primaryKey(),
  createdAt: instant("created_at").notNull().defaultNow(),
  payload: jsonb("payload").$type<StoredReport>().notNull(),
});

export const trendMonths = pgTable(
  "trend_months",
  {
    /** `YYYY-MM` */
    month: text("month").notNull(),
    skillSlug: text("skill_slug")
      .notNull()
      .references(() => skills.slug),
    ads: integer("ads").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.month, t.skillSlug] }),
    index("trend_months_skill_idx").on(t.skillSlug, t.month),
  ],
);

export const trendTotals = pgTable("trend_totals", {
  month: text("month").primaryKey(),
  /** Distinct ads: a repost in the same month counts once. */
  totalAds: integer("total_ads").notNull(),
  /** Ads before reposts were merged. */
  rawAds: integer("raw_ads").notNull().default(0),
  status: trendStatusEnum("status").notNull(),
  /** Why the month is partial or a gap. */
  reason: text("reason"),
});

/** Hacker News "Who is hiring?" aggregates; no post text, author or link. */
export const hnQuarters = pgTable(
  "hn_quarters",
  {
    /** `YYYY-Qn` */
    quarter: text("quarter").notNull(),
    skillSlug: text("skill_slug")
      .notNull()
      .references(() => skills.slug),
    ads: integer("ads").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.quarter, t.skillSlug] }),
    index("hn_quarters_skill_idx").on(t.skillSlug, t.quarter),
  ],
);

export const hnTotals = pgTable("hn_totals", {
  quarter: text("quarter").primaryKey(),
  threads: integer("threads").notNull(),
  ads: integer("ads").notNull(),
});

export const rateBuckets = pgTable(
  "rate_buckets",
  {
    /** Salted hash of the client IP; never the address itself. */
    key: text("key").notNull(),
    windowStart: instant("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart] }),
    index("rate_buckets_window_idx").on(t.windowStart),
  ],
);
