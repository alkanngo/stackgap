import { graphql } from "@/graphql/generated";

/** The numbers above the list: all, over and short of the line under the same filters. */
export const JobCountsQuery = graphql(`
  query JobCounts(
    $filter: JobFilter!
    $overFilter: JobFilter!
    $shortFilter: JobFilter!
    $fullFilter: JobFilter!
    $mySkills: [String!]!
  ) {
    all: jobs(filter: $filter, mySkills: $mySkills, first: 0) {
      totalCount
    }
    over: jobs(filter: $overFilter, mySkills: $mySkills, first: 0) {
      totalCount
    }
    short: jobs(filter: $shortFilter, mySkills: $mySkills, first: 0) {
      totalCount
    }
    full: jobs(filter: $fullFilter, mySkills: $mySkills, first: 0) {
      totalCount
    }
  }
`);
