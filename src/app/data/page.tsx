import { connection } from "next/server";
import Link from "next/link";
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
  ["/trends.csv?data=sweden&skills=react,python", "The Swedish history, limited to chosen skills."],
  [
    "/api/field",
    "Every live ad with its skills, compact JSON with an ETag, used by the front page.",
  ],
  ["/api/health", "Whether the database answers."],
] as const;

/** What the source states, and beside it what it leaves open. */
function Source({
  name,
  href,
  link,
  unclear,
  children,
}: {
  name: string;
  href: string;
  link: string;
  unclear: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-hairline py-4">
      <h3 className="text-lg font-semibold">{name}</h3>
      <div className="md:grid md:grid-cols-2 md:gap-x-10">
        <div className="mt-2 max-w-prose space-y-2">
          {children}
          <p>
            <a href={href} rel="noopener" className={`${LINK} inline-block py-2`}>
              {link}
            </a>
          </p>
        </div>
        <p className="mt-2 max-w-prose text-sm text-ink-2">
          <strong className="text-ink">Unclear:</strong> {unclear}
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
          , their skills and the monthly history can be read by anyone. No key and no sign up. The
          ads are tech jobs from company boards worldwide and from Sweden&apos;s public job ads.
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
              link="Arbetsförmedlingen: open data portal"
              href="https://data.arbetsformedlingen.se/"
              unclear="Its documentation asks those who collect all ads to use its stream API. This site reads one occupation field page by page through the search API."
            >
              <p>
                The search API&apos;s description says the ads are licensed under CC0, and the data
                portal names Creative Commons CC0. Ad texts are written by employers.
              </p>
            </Source>
            <Source
              name="Greenhouse job boards"
              link="Greenhouse Job Board API documentation"
              href="https://docs.greenhouse.io/job-board.html"
              unclear="No explicit licence for republishing by others, and no attribution rule. The ads belong to the employers who publish them."
            >
              <p>
                The Job Board API gives a company&apos;s published jobs, needs no key for reading
                and may be rate limited.
              </p>
            </Source>
            <Source
              name="Ashby job boards"
              link="Ashby job posting API documentation"
              href="https://developers.ashbyhq.com/docs/public-job-posting-api"
              unclear="No explicit licence for republishing by others, and no attribution rule. The ads belong to the employers who publish them."
            >
              <p>
                The public job posting API gives an organisation&apos;s published postings, and is
                described as a way to fill its own careers page.
              </p>
            </Source>
            <Source
              name="Lever job boards"
              link="Lever Postings API documentation"
              href="https://github.com/lever/postings-api"
              unclear="This is Lever telling its customers what is visible, not a licence to republish. The ads belong to the employers who publish them."
            >
              <p>
                The Postings API is described as a way to create a job site. Lever says published
                postings are publicly viewable and may be scraped by third parties.
              </p>
            </Source>
            <Source
              name="Hacker News (the trends only)"
              link="HN Search API"
              href="https://hn.algolia.com/api"
              unclear="There is no licence for the text of the posts. Y Combinator's terms of use forbid scraping and data mining of its site except as it authorizes. They do not name this API, and nothing we read says this use is allowed."
            >
              <p>
                The monthly &ldquo;Who is hiring?&rdquo; threads are read through the Algolia search
                API, which allows <Fixed source="hn.algolia.com/api">10,000</Fixed> requests an hour
                per address. Only counts per skill and quarter are kept: no text, author or link.
              </p>
            </Source>
          </div>
        }
        after={
          <p>
            For that reason this API carries no full ad text: titles, company names, places, links
            to the original, the skills and one short quote for each. If you reuse it, link to the
            original ad, and check the terms above yourself.
          </p>
        }
      >
        <p>
          We read each source&apos;s public pages on{" "}
          <time dateTime="2026-12-31">31 December 2026</time>. This is what they say and do not say.
          It is not legal advice.
        </p>
      </DocSection>
    </main>
  );
}
