/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** Where a known place lies; a place without an area is unknown. */
export type Area =
  | 'ASIA_PACIFIC'
  | 'ELSEWHERE'
  | 'EUROPE'
  | 'NORTH_AMERICA';

export type JobFilter = {
  /** ISO 3166-1 alpha-2; matches any location of the ad. */
  country?: string | null | undefined;
  /** Whole percent, 0 to 100. Unscored ads never pass. */
  minMatch?: number | null | undefined;
  /** True: only over the line. False: only scored ads short of it. */
  over?: boolean | null | undefined;
  q?: string | null | undefined;
  region?: Region | null | undefined;
  /** Skill slugs; an ad must ask for all of them. */
  skills?: Array<string> | null | undefined;
  sources?: Array<Source> | null | undefined;
  workplace?: Array<Workplace> | null | undefined;
};

export type JobSort =
  | 'MATCH'
  | 'NEWEST';

/** Europe includes Sweden. WORLDWIDE is every live ad. */
export type Region =
  | 'ASIA_PACIFIC'
  | 'EUROPE'
  | 'NORTH_AMERICA'
  | 'REMOTE'
  | 'SWEDEN'
  | 'WORLDWIDE';

export type Requirement =
  | 'PREFERRED'
  | 'REQUIRED'
  | 'UNKNOWN';

export type SkillCategory =
  | 'AI_ML'
  | 'BACKEND'
  | 'CLOUD'
  | 'DATA'
  | 'DATABASES'
  | 'DEVOPS'
  | 'FRONTEND'
  | 'LANGUAGES'
  | 'MOBILE'
  | 'SECURITY'
  | 'TESTING'
  | 'TOOLS';

export type Source =
  | 'ASHBY'
  | 'GREENHOUSE'
  | 'LEVER'
  | 'PLATSBANKEN';

export type TrendStatus =
  | 'GAP'
  | 'OK'
  | 'PARTIAL';

export type Workplace =
  | 'HYBRID'
  | 'ONSITE'
  | 'REMOTE'
  | 'UNKNOWN';

export type JobCountsQueryVariables = Exact<{
  filter: JobFilter;
  overFilter: JobFilter;
  shortFilter: JobFilter;
  mySkills: Array<string> | string;
}>;


export type JobCountsQuery = { all: { totalCount: number }, over: { totalCount: number }, short: { totalCount: number } };

export type StatsQueryVariables = Exact<{ [key: string]: never; }>;


export type StatsQuery = { stats: { liveAds: number, scorableAds: number, companies: number, dataDate: string | null, bySource: Array<{ source: Source, ads: number }> } };

export type SkillsQueryVariables = Exact<{ [key: string]: never; }>;


export type SkillsQuery = { skills: Array<{ slug: string, name: string, category: SkillCategory, ads: number }> };

export type JobsQueryVariables = Exact<{
  filter?: JobFilter | null | undefined;
  sort: JobSort;
  mySkills?: Array<string> | string | null | undefined;
  first: number;
  after?: string | null | undefined;
}>;


export type JobsQuery = { jobs: { totalCount: number, pageInfo: { hasNextPage: boolean, endCursor: string | null }, edges: Array<{ node: { ' $fragmentRefs'?: { 'JobCardFragment': JobCardFragment } } }> } };

export type JobCardFragment = { id: string, source: Source, title: string, company: string, city: string | null, country: string | null, language: string | null, workplace: Workplace, url: string, publishedAt: string | null, closedAt: string | null, saved: boolean, locations: Array<{ city: string | null, region: string | null, country: string | null, area: Area | null, url: string }>, skills: Array<{ slug: string, name: string, requirement: Requirement }> } & { ' $fragmentName'?: 'JobCardFragment' };

export type JobQueryVariables = Exact<{
  id: string | number;
}>;


export type JobQuery = { job: (
    { region: string | null, firstSeenAt: string, lastSeenAt: string, skills: Array<{ slug: string, category: SkillCategory, snippet: string }> }
    & { ' $fragmentRefs'?: { 'JobCardFragment': JobCardFragment } }
  ) | null };

export type SavedJobsQueryVariables = Exact<{ [key: string]: never; }>;


export type SavedJobsQuery = { savedJobs: Array<{ ' $fragmentRefs'?: { 'JobCardFragment': JobCardFragment } }> };

export type TrendsQueryVariables = Exact<{
  skills: Array<string> | string;
  from?: string | null | undefined;
  to?: string | null | undefined;
}>;


export type TrendsQuery = { trends: Array<{ slug: string, name: string, points: Array<{ month: string, status: TrendStatus, ads: number | null, totalAds: number | null, rawAds: number | null, share: number | null, reason: string | null }> }> };

export type HiringTrendsQueryVariables = Exact<{
  skills: Array<string> | string;
}>;


export type HiringTrendsQuery = { hiringTrends: Array<{ slug: string, name: string, points: Array<{ quarter: string, threads: number, ads: number, totalAds: number, share: number }> }> };

export type SaveJobMutationVariables = Exact<{
  id: string | number;
}>;


export type SaveJobMutation = { saveJob: { id: string, saved: boolean } };

export type UnsaveJobMutationVariables = Exact<{
  id: string | number;
}>;


export type UnsaveJobMutation = { unsaveJob: { id: string, saved: boolean } };

export type CreateReportMutationVariables = Exact<{
  skills: Array<string> | string;
  region?: Region | null | undefined;
}>;


export type CreateReportMutation = { createReport: { id: string } };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const JobCardFragmentDoc = new TypedDocumentString(`
    fragment JobCard on Job {
  id
  source
  title
  company
  city
  country
  locations {
    city
    region
    country
    area
    url
  }
  language
  workplace
  url
  publishedAt
  closedAt
  saved
  skills {
    slug
    name
    requirement
  }
}
    `, {"fragmentName":"JobCard"}) as unknown as TypedDocumentString<JobCardFragment, unknown>;
export const JobCountsDocument = new TypedDocumentString(`
    query JobCounts($filter: JobFilter!, $overFilter: JobFilter!, $shortFilter: JobFilter!, $mySkills: [String!]!) {
  all: jobs(filter: $filter, mySkills: $mySkills, first: 0) {
    totalCount
  }
  over: jobs(filter: $overFilter, mySkills: $mySkills, first: 0) {
    totalCount
  }
  short: jobs(filter: $shortFilter, mySkills: $mySkills, first: 0) {
    totalCount
  }
}
    `) as unknown as TypedDocumentString<JobCountsQuery, JobCountsQueryVariables>;
export const StatsDocument = new TypedDocumentString(`
    query Stats {
  stats {
    liveAds
    scorableAds
    companies
    dataDate
    bySource {
      source
      ads
    }
  }
}
    `) as unknown as TypedDocumentString<StatsQuery, StatsQueryVariables>;
export const SkillsDocument = new TypedDocumentString(`
    query Skills {
  skills {
    slug
    name
    category
    ads
  }
}
    `) as unknown as TypedDocumentString<SkillsQuery, SkillsQueryVariables>;
export const JobsDocument = new TypedDocumentString(`
    query Jobs($filter: JobFilter, $sort: JobSort!, $mySkills: [String!], $first: Int!, $after: String) {
  jobs(
    filter: $filter
    sort: $sort
    mySkills: $mySkills
    first: $first
    after: $after
  ) {
    totalCount
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      node {
        ...JobCard
      }
    }
  }
}
    fragment JobCard on Job {
  id
  source
  title
  company
  city
  country
  locations {
    city
    region
    country
    area
    url
  }
  language
  workplace
  url
  publishedAt
  closedAt
  saved
  skills {
    slug
    name
    requirement
  }
}`) as unknown as TypedDocumentString<JobsQuery, JobsQueryVariables>;
export const JobDocument = new TypedDocumentString(`
    query Job($id: ID!) {
  job(id: $id) {
    ...JobCard
    region
    firstSeenAt
    lastSeenAt
    skills {
      slug
      category
      snippet
    }
  }
}
    fragment JobCard on Job {
  id
  source
  title
  company
  city
  country
  locations {
    city
    region
    country
    area
    url
  }
  language
  workplace
  url
  publishedAt
  closedAt
  saved
  skills {
    slug
    name
    requirement
  }
}`) as unknown as TypedDocumentString<JobQuery, JobQueryVariables>;
export const SavedJobsDocument = new TypedDocumentString(`
    query SavedJobs {
  savedJobs {
    ...JobCard
  }
}
    fragment JobCard on Job {
  id
  source
  title
  company
  city
  country
  locations {
    city
    region
    country
    area
    url
  }
  language
  workplace
  url
  publishedAt
  closedAt
  saved
  skills {
    slug
    name
    requirement
  }
}`) as unknown as TypedDocumentString<SavedJobsQuery, SavedJobsQueryVariables>;
export const TrendsDocument = new TypedDocumentString(`
    query Trends($skills: [String!]!, $from: String, $to: String) {
  trends(skills: $skills, from: $from, to: $to) {
    slug
    name
    points {
      month
      status
      ads
      totalAds
      rawAds
      share
      reason
    }
  }
}
    `) as unknown as TypedDocumentString<TrendsQuery, TrendsQueryVariables>;
export const HiringTrendsDocument = new TypedDocumentString(`
    query HiringTrends($skills: [String!]!) {
  hiringTrends(skills: $skills) {
    slug
    name
    points {
      quarter
      threads
      ads
      totalAds
      share
    }
  }
}
    `) as unknown as TypedDocumentString<HiringTrendsQuery, HiringTrendsQueryVariables>;
export const SaveJobDocument = new TypedDocumentString(`
    mutation SaveJob($id: ID!) {
  saveJob(id: $id) {
    id
    saved
  }
}
    `) as unknown as TypedDocumentString<SaveJobMutation, SaveJobMutationVariables>;
export const UnsaveJobDocument = new TypedDocumentString(`
    mutation UnsaveJob($id: ID!) {
  unsaveJob(id: $id) {
    id
    saved
  }
}
    `) as unknown as TypedDocumentString<UnsaveJobMutation, UnsaveJobMutationVariables>;
export const CreateReportDocument = new TypedDocumentString(`
    mutation CreateReport($skills: [String!]!, $region: Region) {
  createReport(skills: $skills, region: $region) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateReportMutation, CreateReportMutationVariables>;