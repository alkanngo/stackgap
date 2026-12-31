/** Pothos schema. A test checks that it matches src/contract/schema.graphql exactly. */
import { GraphQLScalarType } from "graphql";
import {
  AREAS,
  nextBestSkillSchema,
  REGIONS,
  SKILL_CATEGORIES,
  SOURCES,
  type LiveLocation,
  type LiveWindow,
  type MatchResult,
  type NextBestSkill,
  type Skill,
  type Source,
  type HiringPoint,
  type HiringSeries,
  type TrendPoint,
  type TrendSeries,
} from "@/contract";
import { scoreAd } from "@/lib/match";
import { AppError } from "@/server/errors";
import { findJob, findJobs, type Job, type JobPage, type JobSkill } from "@/server/jobs";
import { consume } from "@/server/rate-limit";
import { createReport, findReport, parseReportSkills, type Report } from "@/server/reports";
import { listSavedJobs, saveJob, unsaveJob } from "@/server/saved";
import { listSkills, parseSkillSlugs, type SkillWithAds } from "@/server/skills";
import { getStats, type Stats } from "@/server/stats";
import { getHiringTrends, getTrends } from "@/server/trends";
import { newVisitorCookie } from "@/server/visitor";
import { builder } from "./builder";
import { assertCsrfSafe } from "./csrf";

builder.addScalarType(
  "DateTime",
  new GraphQLScalarType<string, string>({
    name: "DateTime",
    description: "UTC instant, ISO 8601.",
    serialize: (value) => String(value),
    parseValue: (value) => String(value),
  }),
);

const upper = (value: string) => value.toUpperCase().replace("-", "_");

/** An enum whose GraphQL names are the upper-case form of the values used in the database. */
function values<T extends string>(all: readonly T[]) {
  return Object.fromEntries(all.map((v) => [upper(v), { value: v }])) as Record<
    Uppercase<T>,
    { value: T }
  >;
}

const SourceEnum = builder.enumType("Source", { values: values(SOURCES) });
const RegionEnum = builder.enumType("Region", {
  description: "Europe includes Sweden. WORLDWIDE is every live ad.",
  values: values(REGIONS),
});
const AreaEnum = builder.enumType("Area", {
  description: "Where a known place lies; a place without an area is unknown.",
  values: values(AREAS),
});
const WorkplaceEnum = builder.enumType("Workplace", {
  values: values(["onsite", "hybrid", "remote", "unknown"] as const),
});
const RequirementEnum = builder.enumType("Requirement", {
  values: values(["required", "preferred", "unknown"] as const),
});
const SkillCategoryEnum = builder.enumType("SkillCategory", { values: values(SKILL_CATEGORIES) });
const TrendStatusEnum = builder.enumType("TrendStatus", {
  values: values(["ok", "gap", "partial"] as const),
});
const JobSortEnum = builder.enumType("JobSort", { values: ["MATCH", "NEWEST"] as const });
const NextBestBasisEnum = builder.enumType("NextBestBasis", {
  values: values(["line", "gain"] as const),
});

type SourceCount = { source: Source; ads: number };

const SourceCountType = builder.objectRef<SourceCount>("SourceCount").implement({
  fields: (t) => ({
    source: t.field({ type: SourceEnum, resolve: (c) => c.source }),
    ads: t.exposeInt("ads"),
  }),
});

const LiveWindowType = builder.objectRef<LiveWindow>("LiveWindow").implement({
  fields: (t) => ({
    days: t.exposeInt("days"),
    since: t.field({ type: "DateTime", resolve: (w) => w.since }),
    until: t.field({ type: "DateTime", resolve: (w) => w.until }),
  }),
});

const StatsType = builder.objectRef<Stats>("Stats").implement({
  fields: (t) => ({
    liveAds: t.exposeInt("liveAds"),
    scorableAds: t.exposeInt("scorableAds", {
      description: "Live ads with enough skills to be scored.",
    }),
    companies: t.exposeInt("companies"),
    bySource: t.field({ type: [SourceCountType], resolve: (s) => s.bySource }),
    dataDate: t.field({
      type: "DateTime",
      nullable: true,
      description: "Null before the first successful ingest.",
      resolve: (s) => s.dataDate,
    }),
    window: t.field({
      type: LiveWindowType,
      nullable: true,
      description: "Publication dates the live set holds; null before the first ingest.",
      resolve: (s) => s.window,
    }),
  }),
});

const SkillType = builder.objectRef<SkillWithAds>("Skill").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    category: t.field({ type: SkillCategoryEnum, resolve: (s) => s.category }),
    ads: t.exposeInt("ads", { description: "Live ads asking for this skill." }),
  }),
});

const JobSkillType = builder.objectRef<JobSkill>("JobSkill").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    category: t.field({ type: SkillCategoryEnum, resolve: (s) => s.category }),
    requirement: t.field({ type: RequirementEnum, resolve: (s) => s.requirement }),
    snippet: t.exposeString("snippet", { description: "Scrubbed evidence from the ad." }),
  }),
});

const JobLocationType = builder.objectRef<LiveLocation>("JobLocation").implement({
  fields: (t) => ({
    city: t.exposeString("city", { nullable: true }),
    region: t.exposeString("region", { nullable: true }),
    country: t.exposeString("country", { nullable: true }),
    area: t.field({ type: AreaEnum, nullable: true, resolve: (l) => l.area }),
    url: t.exposeString("url", { description: "The posting that names this place." }),
  }),
});

const MatchType = builder.objectRef<MatchResult>("Match").implement({
  description: "See MatchResult in the contract.",
  fields: (t) => ({
    have: t.exposeInt("have"),
    total: t.exposeInt("total"),
    skillCount: t.exposeInt("skillCount"),
    scored: t.exposeBoolean("scored"),
    over: t.exposeBoolean("over"),
    ratio: t.exposeFloat("ratio", { nullable: true }),
  }),
});

const JobType = builder.objectRef<Job>("Job").implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    source: t.field({ type: SourceEnum, resolve: (j) => j.source }),
    title: t.exposeString("title"),
    company: t.exposeString("company"),
    city: t.exposeString("city", { nullable: true }),
    region: t.exposeString("region", { nullable: true }),
    country: t.exposeString("country", { nullable: true }),
    locations: t.field({
      type: [JobLocationType],
      description: "Every place of the ad, the main one first; empty when no place is stated.",
      resolve: (j) => j.locations,
    }),
    workplace: t.field({ type: WorkplaceEnum, resolve: (j) => j.workplace }),
    language: t.exposeString("language", { nullable: true }),
    url: t.exposeString("url", { description: "The original ad." }),
    publishedAt: t.field({ type: "DateTime", nullable: true, resolve: (j) => j.publishedAt }),
    firstSeenAt: t.field({ type: "DateTime", resolve: (j) => j.firstSeenAt }),
    lastSeenAt: t.field({ type: "DateTime", resolve: (j) => j.lastSeenAt }),
    closedAt: t.field({ type: "DateTime", nullable: true, resolve: (j) => j.closedAt }),
    saved: t.boolean({ resolve: (j, _args, ctx) => ctx.loaders.saved.load(j.id) }),
    skills: t.field({
      type: [JobSkillType],
      description: "Loaded through DataLoader.",
      resolve: (j, _args, ctx) => ctx.loaders.jobSkills.load(j.id),
    }),
    match: t.field({
      type: MatchType,
      args: { mySkills: t.arg.stringList({ required: true }) },
      resolve: async (j, args, ctx) => {
        const mine = new Set(parseSkillSlugs(args.mySkills));
        return scoreAd(await ctx.loaders.jobSkills.load(j.id), mine);
      },
    }),
  }),
});

type Edge = JobPage["edges"][number];
const JobEdgeType = builder.objectRef<Edge>("JobEdge").implement({
  fields: (t) => ({
    cursor: t.exposeString("cursor"),
    node: t.field({ type: JobType, resolve: (e) => e.node }),
  }),
});

const PageInfoType = builder.objectRef<JobPage["pageInfo"]>("PageInfo").implement({
  fields: (t) => ({
    hasNextPage: t.exposeBoolean("hasNextPage"),
    hasPreviousPage: t.exposeBoolean("hasPreviousPage"),
    startCursor: t.exposeString("startCursor", { nullable: true }),
    endCursor: t.exposeString("endCursor", { nullable: true }),
  }),
});

const JobConnectionType = builder.objectRef<JobPage>("JobConnection").implement({
  fields: (t) => ({
    edges: t.field({ type: [JobEdgeType], resolve: (c) => c.edges }),
    pageInfo: t.field({ type: PageInfoType, resolve: (c) => c.pageInfo }),
    totalCount: t.exposeInt("totalCount"),
  }),
});

const JobFilterInput = builder.inputType("JobFilter", {
  fields: (t) => ({
    q: t.string(),
    sources: t.field({ type: [SourceEnum] }),
    region: t.field({ type: RegionEnum }),
    workplace: t.field({ type: [WorkplaceEnum] }),
    skills: t.stringList({ description: "Skill slugs; an ad must ask for all of them." }),
    country: t.string({ description: "ISO 3166-1 alpha-2; matches any location of the ad." }),
    minMatch: t.int({ description: "Whole percent, 0 to 100. Unscored ads never pass." }),
    over: t.boolean({
      description: "True: only over the line. False: only scored ads short of it.",
    }),
  }),
});

const TrendPointType = builder.objectRef<TrendPoint>("TrendPoint").implement({
  fields: (t) => ({
    month: t.exposeString("month"),
    status: t.field({ type: TrendStatusEnum, resolve: (p) => p.status }),
    ads: t.exposeInt("ads", { nullable: true }),
    totalAds: t.exposeInt("totalAds", {
      nullable: true,
      description: "Distinct ads of the month: a repost counts once.",
    }),
    rawAds: t.exposeInt("rawAds", {
      nullable: true,
      description: "Ads of the month before reposts were merged.",
    }),
    share: t.exposeFloat("share", { nullable: true }),
    reason: t.exposeString("reason", {
      nullable: true,
      description: "Why the month is partial or a gap; null for an ok month.",
    }),
  }),
});

const TrendSeriesType = builder.objectRef<TrendSeries>("TrendSeries").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    points: t.field({ type: [TrendPointType], resolve: (s) => s.points }),
  }),
});

const HiringPointType = builder.objectRef<HiringPoint>("HiringPoint").implement({
  fields: (t) => ({
    quarter: t.exposeString("quarter"),
    threads: t.exposeInt("threads", { description: "Monthly threads pooled in the quarter." }),
    ads: t.exposeInt("ads", { description: "Posts asking for the skill." }),
    totalAds: t.exposeInt("totalAds"),
    share: t.exposeFloat("share"),
  }),
});

const HiringSeriesType = builder.objectRef<HiringSeries>("HiringSeries").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    points: t.field({ type: [HiringPointType], resolve: (s) => s.points }),
  }),
});

type ReportSkill = Skill & { ads: number };
type ReportPayload = Report["payload"];

const ReportSkillType = builder.objectRef<ReportSkill>("ReportSkill").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    category: t.field({ type: SkillCategoryEnum, resolve: (s) => s.category }),
    ads: t.exposeInt("ads"),
  }),
});

const ReportCountsType = builder.objectRef<ReportPayload["counts"]>("ReportCounts").implement({
  fields: (t) => ({
    scored: t.exposeInt("scored"),
    unscored: t.exposeInt("unscored"),
    over: t.exposeInt("over"),
    short: t.exposeInt("short"),
  }),
});

const ReportTotalsType = builder.objectRef<ReportPayload["totals"]>("ReportTotals").implement({
  fields: (t) => ({
    liveAds: t.exposeInt("liveAds"),
    bySource: t.field({
      type: [SourceCountType],
      resolve: (totals) => SOURCES.map((source) => ({ source, ads: totals.bySource[source] })),
    }),
  }),
});

const ReportScoresType = builder.objectRef<ReportPayload["scores"]>("ReportScores").implement({
  fields: (t) => ({
    have: t.exposeIntList("have"),
    total: t.exposeIntList("total"),
  }),
});

const NextBestSkillType = builder.objectRef<NextBestSkill>("NextBestSkill").implement({
  fields: (t) => ({
    slug: t.exposeString("slug"),
    name: t.exposeString("name"),
    adsMoved: t.exposeInt("adsMoved"),
    totalGain: t.exposeFloat("totalGain"),
    basis: t.field({
      type: NextBestBasisEnum,
      resolve: (n) => nextBestSkillSchema.shape.basis.parse(n.basis),
    }),
  }),
});

const ReportType = builder.objectRef<Report>("Report").implement({
  description: "A frozen report; see ReportPayload in the contract.",
  fields: (t) => ({
    id: t.exposeID("id"),
    createdAt: t.field({ type: "DateTime", resolve: (r) => r.createdAt }),
    version: t.int({ resolve: (r) => r.payload.version }),
    region: t.field({
      type: RegionEnum,
      description: "The region of the numbers below. A version 1 report is WORLDWIDE.",
      resolve: (r) => r.region,
    }),
    madeFor: t.field({
      type: RegionEnum,
      description: "The region the report was made for.",
      resolve: (r) => r.madeFor,
    }),
    dataDate: t.field({ type: "DateTime", resolve: (r) => r.payload.dataDate }),
    skills: t.field({ type: [ReportSkillType], resolve: (r) => r.payload.skills }),
    counts: t.field({ type: ReportCountsType, resolve: (r) => r.payload.counts }),
    totals: t.field({ type: ReportTotalsType, resolve: (r) => r.payload.totals }),
    histogram: t.intList({ resolve: (r) => r.payload.histogram }),
    scores: t.field({ type: ReportScoresType, resolve: (r) => r.payload.scores }),
    nextBest: t.field({
      type: NextBestSkillType,
      nullable: true,
      resolve: (r) => r.payload.nextBest,
    }),
  }),
});

builder.queryType({
  fields: (t) => ({
    stats: t.field({
      type: StatsType,
      args: { region: t.arg({ type: RegionEnum, defaultValue: "worldwide" }) },
      resolve: (_root, args) => getStats(args.region),
    }),
    skills: t.field({
      type: [SkillType],
      description: "Each skill's `ads` counts the live ads of the region.",
      args: { region: t.arg({ type: RegionEnum, defaultValue: "worldwide" }) },
      resolve: (_root, args) => listSkills(args.region),
    }),
    jobs: t.field({
      type: JobConnectionType,
      args: {
        filter: t.arg({ type: JobFilterInput }),
        sort: t.arg({ type: JobSortEnum, required: true, defaultValue: "NEWEST" }),
        mySkills: t.arg.stringList({
          description: "Skill slugs. Needed for sort MATCH and for the minMatch and over filters.",
        }),
        first: t.arg.int({ required: true, defaultValue: 20, description: "At most 50." }),
        after: t.arg.string(),
      },
      resolve: (_root, args) => findJobs(args),
    }),
    job: t.field({
      type: JobType,
      nullable: true,
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, args) => findJob(args.id),
    }),
    savedJobs: t.field({
      type: [JobType],
      description:
        "Jobs saved by the current visitor, newest first; empty without a visitor cookie.",
      resolve: (_root, _args, ctx) => listSavedJobs(ctx.visitor.id),
    }),
    trends: t.field({
      type: [TrendSeriesType],
      description: "`from` and `to` are months, YYYY-MM, inclusive.",
      args: {
        skills: t.arg.stringList({ required: true }),
        from: t.arg.string(),
        to: t.arg.string(),
      },
      resolve: (_root, args) => getTrends(args.skills, args.from, args.to),
    }),
    hiringTrends: t.field({
      type: [HiringSeriesType],
      description:
        'Hacker News "Who is hiring?" by quarter. `from` and `to` are quarters, YYYY-Qn, inclusive.',
      args: {
        skills: t.arg.stringList({ required: true }),
        from: t.arg.string(),
        to: t.arg.string(),
      },
      resolve: (_root, args) => getHiringTrends(args.skills, args.from, args.to),
    }),
    report: t.field({
      type: ReportType,
      nullable: true,
      description:
        "`region` picks another frozen block; without it, the region the report was made for.",
      args: { id: t.arg.id({ required: true }), region: t.arg({ type: RegionEnum }) },
      resolve: (_root, args) => findReport(args.id, args.region),
    }),
  }),
});

builder.mutationType({
  fields: (t) => ({
    saveJob: t.field({
      type: JobType,
      description: "Creates the visitor cookie on first use.",
      args: { id: t.arg.id({ required: true }) },
      resolve: async (_root, args, ctx) => {
        assertCsrfSafe(ctx.request);
        const cookie = ctx.visitor.id ? null : newVisitorCookie(ctx.request);
        const visitorId = ctx.visitor.id ?? cookie!.id;
        const job = await saveJob(visitorId, args.id);
        // Only a save that worked leaves a cookie behind.
        ctx.visitor.id = visitorId;
        if (cookie) ctx.state.setCookie = cookie.header;
        ctx.loaders.saved.clear(job.id);
        return job;
      },
    }),
    unsaveJob: t.field({
      type: JobType,
      args: { id: t.arg.id({ required: true }) },
      resolve: async (_root, args, ctx) => {
        assertCsrfSafe(ctx.request);
        const job = await unsaveJob(ctx.visitor.id, args.id);
        ctx.loaders.saved.clear(job.id);
        return job;
      },
    }),
    createReport: t.field({
      type: ReportType,
      description: "The server computes the report from current data and freezes it.",
      args: {
        skills: t.arg.stringList({ required: true }),
        region: t.arg({ type: RegionEnum, defaultValue: "worldwide" }),
      },
      resolve: async (_root, args, ctx) => {
        assertCsrfSafe(ctx.request);
        const skills = parseReportSkills(args.skills);
        const rate = await consume("report", ctx.request);
        if (!rate.allowed) {
          throw new AppError("RATE_LIMITED", "Too many new reports. Try again later.", {
            retryAfter: rate.retryAfter,
            http: { status: 429, headers: { "Retry-After": String(rate.retryAfter) } },
          });
        }
        return createReport(skills, args.region ?? "worldwide");
      },
    }),
  }),
});

export const schema = builder.toSchema({ sortSchema: false });
schema.description = [
  "Target schema for /api/graphql. The API is built with Pothos and must match this file.",
  "Limits: depth 8, a cost limit, and 60 requests per minute per IP for outside callers.",
].join("\n");
