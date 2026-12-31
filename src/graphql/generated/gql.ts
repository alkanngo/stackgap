/* eslint-disable */
import * as types from './graphql';



/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  query JobCounts(\n    $filter: JobFilter!\n    $overFilter: JobFilter!\n    $shortFilter: JobFilter!\n    $mySkills: [String!]!\n  ) {\n    all: jobs(filter: $filter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    over: jobs(filter: $overFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    short: jobs(filter: $shortFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n  }\n": typeof types.JobCountsDocument,
    "\n  query Stats {\n    stats {\n      liveAds\n      scorableAds\n      companies\n      dataDate\n      bySource {\n        source\n        ads\n      }\n    }\n  }\n": typeof types.StatsDocument,
    "\n  query Skills {\n    skills {\n      slug\n      name\n      category\n      ads\n    }\n  }\n": typeof types.SkillsDocument,
    "\n  query Jobs(\n    $filter: JobFilter\n    $sort: JobSort!\n    $mySkills: [String!]\n    $first: Int!\n    $after: String\n  ) {\n    jobs(filter: $filter, sort: $sort, mySkills: $mySkills, first: $first, after: $after) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        node {\n          ...JobCard\n        }\n      }\n    }\n  }\n": typeof types.JobsDocument,
    "\n  fragment JobCard on Job {\n    id\n    source\n    title\n    company\n    city\n    country\n    locations {\n      city\n      region\n      country\n      area\n      url\n    }\n    language\n    workplace\n    url\n    publishedAt\n    closedAt\n    saved\n    skills {\n      slug\n      name\n      requirement\n    }\n  }\n": typeof types.JobCardFragmentDoc,
    "\n  query Job($id: ID!) {\n    job(id: $id) {\n      ...JobCard\n      region\n      firstSeenAt\n      lastSeenAt\n      skills {\n        slug\n        category\n        snippet\n      }\n    }\n  }\n": typeof types.JobDocument,
    "\n  query SavedJobs {\n    savedJobs {\n      ...JobCard\n    }\n  }\n": typeof types.SavedJobsDocument,
    "\n  query Trends($skills: [String!]!, $from: String, $to: String) {\n    trends(skills: $skills, from: $from, to: $to) {\n      slug\n      name\n      points {\n        month\n        status\n        ads\n        totalAds\n        rawAds\n        share\n        reason\n      }\n    }\n  }\n": typeof types.TrendsDocument,
    "\n  query HiringTrends($skills: [String!]!) {\n    hiringTrends(skills: $skills) {\n      slug\n      name\n      points {\n        quarter\n        threads\n        ads\n        totalAds\n        share\n      }\n    }\n  }\n": typeof types.HiringTrendsDocument,
    "\n  mutation SaveJob($id: ID!) {\n    saveJob(id: $id) {\n      id\n      saved\n    }\n  }\n": typeof types.SaveJobDocument,
    "\n  mutation UnsaveJob($id: ID!) {\n    unsaveJob(id: $id) {\n      id\n      saved\n    }\n  }\n": typeof types.UnsaveJobDocument,
    "\n  mutation CreateReport($skills: [String!]!, $region: Region) {\n    createReport(skills: $skills, region: $region) {\n      id\n    }\n  }\n": typeof types.CreateReportDocument,
};
const documents: Documents = {
    "\n  query JobCounts(\n    $filter: JobFilter!\n    $overFilter: JobFilter!\n    $shortFilter: JobFilter!\n    $mySkills: [String!]!\n  ) {\n    all: jobs(filter: $filter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    over: jobs(filter: $overFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    short: jobs(filter: $shortFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n  }\n": types.JobCountsDocument,
    "\n  query Stats {\n    stats {\n      liveAds\n      scorableAds\n      companies\n      dataDate\n      bySource {\n        source\n        ads\n      }\n    }\n  }\n": types.StatsDocument,
    "\n  query Skills {\n    skills {\n      slug\n      name\n      category\n      ads\n    }\n  }\n": types.SkillsDocument,
    "\n  query Jobs(\n    $filter: JobFilter\n    $sort: JobSort!\n    $mySkills: [String!]\n    $first: Int!\n    $after: String\n  ) {\n    jobs(filter: $filter, sort: $sort, mySkills: $mySkills, first: $first, after: $after) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        node {\n          ...JobCard\n        }\n      }\n    }\n  }\n": types.JobsDocument,
    "\n  fragment JobCard on Job {\n    id\n    source\n    title\n    company\n    city\n    country\n    locations {\n      city\n      region\n      country\n      area\n      url\n    }\n    language\n    workplace\n    url\n    publishedAt\n    closedAt\n    saved\n    skills {\n      slug\n      name\n      requirement\n    }\n  }\n": types.JobCardFragmentDoc,
    "\n  query Job($id: ID!) {\n    job(id: $id) {\n      ...JobCard\n      region\n      firstSeenAt\n      lastSeenAt\n      skills {\n        slug\n        category\n        snippet\n      }\n    }\n  }\n": types.JobDocument,
    "\n  query SavedJobs {\n    savedJobs {\n      ...JobCard\n    }\n  }\n": types.SavedJobsDocument,
    "\n  query Trends($skills: [String!]!, $from: String, $to: String) {\n    trends(skills: $skills, from: $from, to: $to) {\n      slug\n      name\n      points {\n        month\n        status\n        ads\n        totalAds\n        rawAds\n        share\n        reason\n      }\n    }\n  }\n": types.TrendsDocument,
    "\n  query HiringTrends($skills: [String!]!) {\n    hiringTrends(skills: $skills) {\n      slug\n      name\n      points {\n        quarter\n        threads\n        ads\n        totalAds\n        share\n      }\n    }\n  }\n": types.HiringTrendsDocument,
    "\n  mutation SaveJob($id: ID!) {\n    saveJob(id: $id) {\n      id\n      saved\n    }\n  }\n": types.SaveJobDocument,
    "\n  mutation UnsaveJob($id: ID!) {\n    unsaveJob(id: $id) {\n      id\n      saved\n    }\n  }\n": types.UnsaveJobDocument,
    "\n  mutation CreateReport($skills: [String!]!, $region: Region) {\n    createReport(skills: $skills, region: $region) {\n      id\n    }\n  }\n": types.CreateReportDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query JobCounts(\n    $filter: JobFilter!\n    $overFilter: JobFilter!\n    $shortFilter: JobFilter!\n    $mySkills: [String!]!\n  ) {\n    all: jobs(filter: $filter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    over: jobs(filter: $overFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n    short: jobs(filter: $shortFilter, mySkills: $mySkills, first: 0) {\n      totalCount\n    }\n  }\n"): typeof import('./graphql').JobCountsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Stats {\n    stats {\n      liveAds\n      scorableAds\n      companies\n      dataDate\n      bySource {\n        source\n        ads\n      }\n    }\n  }\n"): typeof import('./graphql').StatsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Skills {\n    skills {\n      slug\n      name\n      category\n      ads\n    }\n  }\n"): typeof import('./graphql').SkillsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Jobs(\n    $filter: JobFilter\n    $sort: JobSort!\n    $mySkills: [String!]\n    $first: Int!\n    $after: String\n  ) {\n    jobs(filter: $filter, sort: $sort, mySkills: $mySkills, first: $first, after: $after) {\n      totalCount\n      pageInfo {\n        hasNextPage\n        endCursor\n      }\n      edges {\n        node {\n          ...JobCard\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').JobsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment JobCard on Job {\n    id\n    source\n    title\n    company\n    city\n    country\n    locations {\n      city\n      region\n      country\n      area\n      url\n    }\n    language\n    workplace\n    url\n    publishedAt\n    closedAt\n    saved\n    skills {\n      slug\n      name\n      requirement\n    }\n  }\n"): typeof import('./graphql').JobCardFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Job($id: ID!) {\n    job(id: $id) {\n      ...JobCard\n      region\n      firstSeenAt\n      lastSeenAt\n      skills {\n        slug\n        category\n        snippet\n      }\n    }\n  }\n"): typeof import('./graphql').JobDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SavedJobs {\n    savedJobs {\n      ...JobCard\n    }\n  }\n"): typeof import('./graphql').SavedJobsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Trends($skills: [String!]!, $from: String, $to: String) {\n    trends(skills: $skills, from: $from, to: $to) {\n      slug\n      name\n      points {\n        month\n        status\n        ads\n        totalAds\n        rawAds\n        share\n        reason\n      }\n    }\n  }\n"): typeof import('./graphql').TrendsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query HiringTrends($skills: [String!]!) {\n    hiringTrends(skills: $skills) {\n      slug\n      name\n      points {\n        quarter\n        threads\n        ads\n        totalAds\n        share\n      }\n    }\n  }\n"): typeof import('./graphql').HiringTrendsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveJob($id: ID!) {\n    saveJob(id: $id) {\n      id\n      saved\n    }\n  }\n"): typeof import('./graphql').SaveJobDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnsaveJob($id: ID!) {\n    unsaveJob(id: $id) {\n      id\n      saved\n    }\n  }\n"): typeof import('./graphql').UnsaveJobDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateReport($skills: [String!]!, $region: Region) {\n    createReport(skills: $skills, region: $region) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateReportDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
