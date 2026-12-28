/** The queries offered on /data. A test runs each of them against the schema and its limits. */

export interface Example {
  id: string;
  label: string;
  query: string;
}

export const EXAMPLES: readonly Example[] = [
  {
    id: "totals",
    label: "Totals",
    query: `{
  stats {
    liveAds
    scorableAds
    companies
    dataDate
    bySource { source ads }
  }
}`,
  },
  {
    id: "jobs",
    label: "Best matches",
    query: `{
  jobs(mySkills: ["react", "typescript", "sql"], sort: MATCH, first: 3) {
    totalCount
    edges {
      node {
        title
        company
        url
        match(mySkills: ["react", "typescript", "sql"]) { have total over }
        skills { name requirement }
      }
    }
  }
}`,
  },
  {
    id: "skills",
    label: "Skills",
    query: `{
  skills {
    slug
    name
    category
    ads
  }
}`,
  },
  {
    id: "trends",
    label: "Trend",
    query: `{
  trends(skills: ["python"], from: "2025-01", to: "2025-12") {
    name
    points { month status ads totalAds share }
  }
}`,
  },
];
