import { connection } from "next/server";
import { RegionLink as Link } from "@/components/region-link";
import {
  Code,
  DocHeader,
  DocSection,
  Entry,
  Ledger,
  type Contents,
} from "@/components/docs/layout";
import { EXAMPLES } from "@/components/docs/examples";
import { QueryRunner } from "@/components/docs/query-runner";
import { formatBody } from "@/components/docs/run-query";
import { SchemaOverview } from "@/components/docs/schema-overview";
import { pageMetadata } from "@/components/docs/site";
import { Fixed, formatDay } from "@/components/docs/values";
import { buttonClass } from "@/components/button";
import { Metric, formatCount } from "@/components/metric";
import { replyTo } from "@/graphql/handler";
import { MAX_ALIASES, MAX_BODY_BYTES, MAX_COST, MAX_DEPTH, MAX_TOKENS } from "@/graphql/limits";
import { runMetric } from "@/lib/metrics/run";
import { REPOSITORY_URL } from "@/lib/repository";
import { requestSiteUrl } from "@/lib/site-url";
import { MAX_PAGE_SIZE } from "@/server/jobs";
import { LIMITS } from "@/server/rate-limit";
import { MAX_SAVED_PER_VISITOR } from "@/server/saved";
import { MAX_REPORT_SKILLS } from "@/server/skills";
import { MAX_TREND_SKILLS } from "@/server/trends";

export const metadata = pageMetadata(
  "/data",
  "Data and API",
  "A public GraphQL API over live tech job ads worldwide and their skills, with its limits, sources and their terms.",
);

const CONTENTS: Contents = [
  { id: "endpoint", title: "Endpoint" },
  { id: "files", title: "Files to download" },
  { id: "schema", title: "Schema" },
  { id: "limits", title: "Limits" },
  { id: "sources", title: "Sources and licences" },
  { id: "removal", title: "Removal" },
];

const LIMIT_ROWS: readonly [term: string, value: string, detail?: string][] = [
  ["Requests from scripts and other sites", `${LIMITS.api.limit} a minute`, "Per address."],
  ["Requests from this site's own pages", `${LIMITS.page.limit} a minute`, "Per address."],
  ["New reports", `${LIMITS.report.limit} an hour`, "Per address."],
  ["Query depth", `${MAX_DEPTH}`],
  [
    "Query cost",
    formatCount(MAX_COST),
    "Lists multiply, and fields that reach the database weigh more.",
  ],
  ["Aliases in a request", `${MAX_ALIASES}`],
  ["Tokens in a document", formatCount(MAX_TOKENS)],
  ["Request body", `${MAX_BODY_BYTES / 1024} KB`],
  ["Jobs per page", `${MAX_PAGE_SIZE}`],
  ["Skills in a trends query", `${MAX_TREND_SKILLS}`],
  ["Skills in a report", `${MAX_REPORT_SKILLS}`],
  ["Saved jobs per visitor", `${MAX_SAVED_PER_VISITOR}`],
];

const LINK = "underline underline-offset-4";

const PATHS = [
  ["/trends.csv?skills=react,python", "The Hacker News quarters, limited to chosen skills."],
  ["/trends.csv?data=sweden&skills=react,python", "The Swedish history, limited to chosen skills."],
  [
    "/api/field",
    "Every live ad with its skills, compact JSON with an ETag, used by the front page.",
  ],
  ["/api/health", "Whether the database answers."],
] as const;

/** What is read, and beside it what is said about a licence. */
function Source({
  name,
  links,
  licence,
  children,
}: {
  name: string;
  links: readonly (readonly [words: string, href: string])[];
  licence: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-hairline py-4">
      <h3 className="text-lg font-semibold">{name}</h3>
      <div className="md:grid md:grid-cols-2 md:gap-x-10">
        <div className="mt-2 max-w-prose space-y-2">
          {children}
          <p className="flex flex-wrap gap-x-5">
            {links.map(([words, href]) => (
              <a key={href} href={href} rel="noopener" className={`${LINK} inline-block py-2`}>
                {words}
              </a>
            ))}
          </p>
        </div>
        <p className="mt-2 max-w-prose text-sm text-ink-2">
          <strong className="text-ink">Licence:</strong> {licence}
        </p>
      </div>
    </div>
  );
}

export default async function DataPage() {
  await connection();
  const [liveValue, last, example] = await Promise.all([
    runMetric("ads.live"),
    runMetric("ingest.last"),
    replyTo(EXAMPLES[0]!.query).then(async (r) => formatBody(await r.text())),
  ]);
  const live = Number(liveValue);
  const endpoint = new URL("/api/graphql", await requestSiteUrl()).href;

  return (
    <main data-own-line>
      <DocHeader title="Data and API" contents={CONTENTS}>
        <p>
          The <Metric id="ads.live" value={live} className="font-semibold text-ink" /> live ads
          behind this site
          {typeof last === "string" && (
            <>
              {" "}
              (read <time dateTime={last}>{formatDay(last)}</time>)
            </>
          )}
          , their skills and both histories can be read by anyone. No key and no sign up. The ads
          are tech jobs from company boards we chose and from Sweden&apos;s public job ads, not
          every ad there is: a region&apos;s figures are not a sample of its job market.
        </p>
      </DocHeader>

      <section id="try" aria-label="Try a query" className="pb-8">
        <QueryRunner first={{ body: example, at: new Date().toISOString() }} />
        <noscript>
          <p>Running a query here needs JavaScript. The endpoint below works from any client.</p>
        </noscript>
        <p className="mt-4 text-sm text-ink-2">
          Run counts towards <Fixed source="the server's configuration">{LIMITS.page.limit}</Fixed>{" "}
          requests a minute per address; scripts get{" "}
          <Fixed source="the server's configuration">{LIMITS.api.limit}</Fixed>. Queries may nest{" "}
          <Fixed source="the server's configuration">{MAX_DEPTH}</Fixed> deep.{" "}
          <a href="#limits" className={`${LINK} inline-block py-2`}>
            All limits
          </a>
        </p>
      </section>

      <DocSection
        id="endpoint"
        title="Endpoint"
        note={
          <p>
            Any web page may read it from a browser, without cookies. The changes (saving a job,
            making a report) need a JSON POST from this site, or from a client that sends no Origin
            header.
          </p>
        }
      >
        <p>
          One GraphQL endpoint at <code className="wrap-break-word">/api/graphql</code>. Send a POST
          with a JSON body, or a GET for a query. Introspection is on, so GraphQL tools can read the
          schema from it.
        </p>
        <Code label="Example with curl">{`curl -s ${endpoint} \\
  -H 'content-type: application/json' \\
  -d '{"query":"{ stats { liveAds dataDate } }"}'`}</Code>
      </DocSection>

      <DocSection
        id="files"
        title="Files to download"
        note={
          <dl className="space-y-3">
            {PATHS.map(([path, what]) => (
              <div key={path}>
                <dt>
                  <code className="text-ink wrap-break-word">{path}</code>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        }
      >
        <p>
          The Hacker News history as CSV: one row per quarter and skill, with the posts asking for
          the skill, all posts of the quarter, the share, the number of monthly threads and whether
          the quarter was unfinished when read.
        </p>
        <p>
          <a href="/trends.csv" download className={buttonClass()}>
            Download the Hacker News history as CSV
          </a>
        </p>
        <p>
          The Swedish monthly history as CSV: one row per month and skill, with the status of the
          month, the ads asking for the skill, all ads of the month and the share. A gap has empty
          values, not zeros. Months marked partial undercount skills; why is explained under{" "}
          <Link href="/methods#faults" className={LINK}>
            known faults
          </Link>
          .
        </p>
        <p>
          <a href="/trends.csv?data=sweden" download className={buttonClass()}>
            Download the Swedish history as CSV
          </a>
        </p>
      </DocSection>

      <DocSection id="schema" title="Schema" wide={<SchemaOverview />}>
        <p>
          Lists, counts and reports take an optional <code>region</code>. Left out, it is Worldwide,
          and every number on this page is counted that way.
        </p>
        <p>
          What each number means is on the{" "}
          <Link href="/methods" className={`${LINK} inline-block py-2`}>
            methods page
          </Link>
          .
        </p>
      </DocSection>

      <DocSection
        id="limits"
        title="Limits"
        wide={
          <Ledger testId="limits" columns>
            {LIMIT_ROWS.map(([term, value, detail]) => (
              <Entry
                key={term}
                compact
                term={term}
                value={<Fixed source="the server's configuration">{value}</Fixed>}
              >
                {detail}
              </Entry>
            ))}
          </Ledger>
        }
        after={
          <>
            <p>
              Over a rate limit the reply is HTTP <Fixed source="HTTP status code">429</Fixed> with
              a <code>Retry-After</code> header in seconds. Which of the two request limits applies
              is judged from headers the caller sends, so it is a courtesy, not a security boundary.
            </p>
            <p>
              The limits are per address only where the host tells the app each caller&apos;s
              address. Otherwise all callers share them.
            </p>
          </>
        }
      />

      <DocSection
        id="sources"
        title="Sources and licences"
        wide={
          <div className="border-t border-ink">
            <Source
              name="Platsbanken and the historical ads (Arbetsförmedlingen)"
              links={[
                [
                  "JobStream documentation",
                  "https://gitlab.com/arbetsformedlingen/job-ads/jobsearch-apis/-/blob/main/docs/GettingStartedJobStreamEN.md",
                ],
                ["Historical ad files", "https://data.arbetsformedlingen.se/annonser/historiska/"],
              ]}
              licence="The JobStream API’s description says “Ads are licensed under CC0”. The page of the historical files states no licence."
            >
              <p>
                Live ads come from the JobStream API: a snapshot of all open ads for the first load,
                then the new, changed and removed ones, filtered to the Data/IT field. The JobSearch
                API is asked once a day for the number of ads only, as a check. The history comes
                from the downloadable files.
              </p>
            </Source>
            <Source
              name="Greenhouse job boards"
              links={[["Job Board API documentation", "https://docs.greenhouse.io/job-board.html"]]}
              licence="None is stated for the ads."
            >
              <p>
                The Job Board API, read without a key. Its documentation says: &ldquo;Requests may
                be rate limited for security and traffic reasons.&rdquo;
              </p>
            </Source>
            <Source
              name="Ashby job boards"
              links={[
                [
                  "Job posting API documentation",
                  "https://developers.ashbyhq.com/docs/public-job-posting-api",
                ],
              ]}
              licence="None is stated for the ads."
            >
              <p>
                The job posting API, which returns &ldquo;all currently published Job Postings for
                your organization&rdquo; and is meant to fill an organisation&apos;s own careers
                page. Ads marked as not listed are left out.
              </p>
            </Source>
            <Source
              name="Lever job boards"
              links={[["Postings API documentation", "https://github.com/lever/postings-api"]]}
              licence="None is stated for the ads."
            >
              <p>
                The Postings API. Its documentation says: &ldquo;This API is designed to help you
                create a job site.&rdquo; It warns its customers: &ldquo;These jobs may be scraped
                by third parties.&rdquo;
              </p>
            </Source>
            <Source
              name="Hacker News (the trends only)"
              links={[
                ["API documentation", "https://github.com/HackerNews/API"],
                [
                  "Y Combinator’s announcement",
                  "https://www.ycombinator.com/blog/hacker-news-api/",
                ],
                ["Terms of use", "https://www.ycombinator.com/legal/"],
              ]}
              licence="None is stated for the posts. Y Combinator’s terms restrict automated collection: “you will not engage in or use any data mining, robots, scraping or similar data gathering or extraction methods.”"
            >
              <p>
                The monthly &ldquo;Who is hiring?&rdquo; threads, through the official API, a few
                comments at a time; a finished quarter is not read again unless the way of counting
                changes. Only counts per skill and quarter are kept: no text, author or link.
              </p>
              <p>
                The API&apos;s documentation says: &ldquo;There is currently no rate limit.&rdquo; Y
                Combinator announced it on <time dateTime="2014-10-07">7 October 2014</time>:
                &ldquo;Because there are a lot of apps and projects out there that rely on scraping
                the site to access the data inside it, we decided it would be best to release a
                proper API&rdquo;.
              </p>
            </Source>
          </div>
        }
        after={
          <p>
            Of a job ad, this site and its API show the title, company, place, skills, short quotes,
            dates and a link to the original, never the full text. Pages of company-board ads ask
            search engines not to index them. An ad taken down at the source leaves the lists and
            counts at the next daily ingest; of a company-board ad only the title and company then
            stay, on its own page and in the saved list of a visitor who saved it. An employer can{" "}
            <a href="#removal" className={LINK}>
              have its ads removed
            </a>
            . If you reuse the data, link to the original ad.
          </p>
        }
      >
        <p>
          What is read from each source and what it says about reuse, as read on{" "}
          <time dateTime="2027-01-01">1 January 2027</time>. It is not legal advice.
        </p>
      </DocSection>

      <DocSection id="removal" title="Removing an employer&rsquo;s ads">
        <p>
          An employer can have its ads removed:{" "}
          <a href={`${REPOSITORY_URL}/issues/new`} rel="noopener" className={LINK}>
            open an issue in the GitHub repository
          </a>
          . Write your company&rsquo;s name and a link to the ad or to your job board. The ads are
          then taken off this site and not read again.
        </p>
        <p>An issue is public, so leave out names of people and anything else that is private.</p>
      </DocSection>
    </main>
  );
}
