/** The documents the pages use. Add more here (or next to a component) and run `npm run codegen`. */
import { graphql } from "./generated";

export const StatsQuery = graphql(`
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
`);

export const SkillsQuery = graphql(`
  query Skills {
    skills {
      slug
      name
      category
      ads
    }
  }
`);

export const JobsQuery = graphql(`
  query Jobs(
    $filter: JobFilter
    $sort: JobSort!
    $mySkills: [String!]
    $first: Int!
    $after: String
  ) {
    jobs(filter: $filter, sort: $sort, mySkills: $mySkills, first: $first, after: $after) {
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
`);

export const JobCardFields = graphql(`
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
`);

export const JobQuery = graphql(`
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
`);

export const SavedJobsQuery = graphql(`
  query SavedJobs {
    savedJobs {
      ...JobCard
    }
  }
`);

export const TrendsQuery = graphql(`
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
`);

export const HiringTrendsQuery = graphql(`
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
`);

export const SaveJobMutation = graphql(`
  mutation SaveJob($id: ID!) {
    saveJob(id: $id) {
      id
      saved
    }
  }
`);

export const UnsaveJobMutation = graphql(`
  mutation UnsaveJob($id: ID!) {
    unsaveJob(id: $id) {
      id
      saved
    }
  }
`);

export const CreateReportMutation = graphql(`
  mutation CreateReport($skills: [String!]!, $region: Region) {
    createReport(skills: $skills, region: $region) {
      id
    }
  }
`);
