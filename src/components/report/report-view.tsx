import Link from "next/link";
import { buttonClass } from "@/components/button";
import { compareBest, headingsFor, namesFew } from "@/lib/match";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { groupsOf, Mass, Pile, totalSize, Unscored } from "./picture";
import { longDate } from "./words";

/**
 * Everything on this page comes from the stored report; nothing is computed from today's ads.
 * First one picture of it all against the line, then the ads and skills by name.
 */
export function ReportView({ report }: { report: Report }) {
  const { id, payload, createdAt, named } = report;
  const next = payload.nextBest;
  const retry = `/?skills=${payload.skills.map((s) => encodeURIComponent(s.slug)).join(",")}`;
  const { over, unscored } = payload.counts;
  const groups = groupsOf(report);
  const count = (name: "over" | "unscored") => ({
    id: "report.count",
    params: { id, count: name },
    value: payload.counts[name],
  });
  return (
    <main className="[print-color-adjust:exact]">
      {/*
       * One picture: the sentence and the mass short of the line, the total and the matching
       * ads past it. On a phone the sentence covers the line, which starts at the figure.
       */}
      <div className="split grid-rows-[auto_auto_1fr] pb-8">
        <header className="short-side col-start-1 row-start-1 pt-6 pb-8 max-sm:col-span-2 max-sm:bg-surface max-sm:pr-0 md:pt-10">
          <h1 className="text-sm font-bold">Stack report</h1>
          <p className="text-sm text-ink-2">
            Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
          </p>
          <p className="wide mt-3 max-w-3xl text-xl font-extrabold">
            <span className="block">
              <Metric {...count("over")} className="text-over" />{" "}
              {over === 1 ? "ad matches" : "ads match"} these skills.
            </span>
            <span className="block">
              {next?.basis === "line" ? (
                <>
                  <span className="wrap-anywhere">{next.name}</span>{" "}
                  <span className="whitespace-nowrap">
                    would add <Metric id="report.moved" params={{ id }} value={next.adsMoved} />.
                  </span>
                </>
              ) : next ? (
                "No single skill moves another ad over the line."
              ) : (
                "They cover everything the ads ask for."
              )}
            </span>
          </p>
          <ul
            aria-label="Skills in this report, with the ads asking for each"
            className="mt-4 flex flex-wrap gap-x-5 gap-y-1"
          >
            {payload.skills.map((skill) => (
              <li key={skill.slug} className="wrap-anywhere">
                <span className="font-semibold">{skill.name}</span>{" "}
                <span className="text-sm text-ink-3">
                  <Metric
                    id="report.skill.ads"
                    params={{ id, skill: skill.slug }}
                    value={skill.ads}
                  />{" "}
                  ads
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-start gap-2 print:hidden">
            <LinkActions path={`/r/${id}`} />
            {/* a full page load: that is when the skills in the address are read */}
            <a href={retry} className={buttonClass("outline")}>
              Try these skills now
            </a>
          </div>
        </header>

        <p
          className="over-side @container col-start-2 row-start-2 self-end sm:row-start-1 sm:pb-6"
          style={{ "--total": totalSize(over) } as React.CSSProperties}
        >
          <Metric
            {...count("over")}
            className="wide block text-[length:var(--total)] leading-none font-extrabold text-over"
          />
          <span className="block text-sm leading-tight font-semibold sm:text-lg">
            {over === 1 ? "ad matches" : "ads match"}
          </span>
          <span className="block text-xs text-ink-3 sm:text-sm" data-number-source="definition">
            {formatPercent(70)} match or more
          </span>
        </p>

        <section
          aria-label={
            named?.groups
              ? "Ads short of the line, by how many more skills each needs"
              : "Ads short of the line, by match"
          }
          className="short-side col-start-1 row-span-2 row-start-2 pt-1 sm:row-span-1"
        >
          <Mass groups={groups} />
        </section>
        <div className="over-side col-start-2 row-start-3 pt-4 sm:row-start-2 sm:pt-1">
          <Pile n={over} groups={groups} />
        </div>
      </div>

      {/* Side by side where there is room; stacked, they cover the line. */}
      <div className="split pt-4 max-lg:block max-lg:bg-surface">
        <div className="short-side max-lg:pr-0">
          <Matches report={report} />
        </div>
        <div className="over-side max-lg:mt-10 max-lg:pl-0">
          <NextSkills report={report} />
        </div>
      </div>

      <div className="space-y-2 bg-surface pt-10 pb-8 text-sm text-ink-2">
        <p className="max-w-prose">
          These numbers do not change. The ads were read on{" "}
          <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad matches when
          the skills cover at least <span data-number-source="definition">{formatPercent(70)}</span>{" "}
          of what it asks for.
          {!named?.groups && " This report did not keep how many skills each ad was short."}
        </p>
        <p className="max-w-prose">
          Of <Metric id="report.live" params={{ id }} value={payload.totals.liveAds} /> live ads,{" "}
          <Metric
            id="report.count"
            params={{ id, count: "scored" }}
            value={payload.counts.scored}
          />{" "}
          could be scored. <Metric {...count("unscored")} /> named fewer than two technologies, so
          they got no score.
        </p>
        <Unscored n={unscored} />
      </div>
    </main>
  );
}

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="wide border-b border-ink pb-2 text-lg font-bold">
      {children}
    </h2>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="pt-2 text-sm text-ink-3">{children}</p>;
}

function Matches({ report: { id, payload, named } }: { report: Report }) {
  const { over } = payload.counts;
  // Reports made before the list was ordered by skills held keep their order, and get no headings.
  const standings = (named?.matches ?? []).map((ad) => ({
    have: ad.percent,
    total: 100,
    scored: true,
    matched: ad.held,
  }));
  const headings = standings.every((s, i) => i === 0 || compareBest(standings[i - 1]!, s) <= 0)
    ? headingsFor(standings)
    : [];
  return (
    <section aria-labelledby="matches">
      <Heading id="matches">Best matches</Heading>
      {over === 0 ? (
        <Note>No ad matched these skills.</Note>
      ) : !named ? (
        <Note>This report was made before reports kept the names of ads, so it lists none.</Note>
      ) : (
        <>
          <ol>
            {named.matches.map((ad, i) => (
              <li
                key={ad.id}
                className="flex flex-wrap items-start gap-x-4 border-b border-hairline py-3"
              >
                {headings[i]?.map((heading) => (
                  <p
                    key={heading}
                    data-group-heading
                    data-number-source="frozen report"
                    className="basis-full pb-1 text-xs font-bold text-ink-2"
                  >
                    {heading}
                  </p>
                ))}
                <div className="min-w-0 flex-1">
                  <p className="text-base leading-snug font-bold wrap-anywhere sm:text-lg">
                    <Link
                      href={`/jobs/${encodeURIComponent(ad.id)}`}
                      prefetch={false}
                      data-number-source="ad title"
                      className="underline-offset-4 hover:underline"
                    >
                      {ad.title}
                    </Link>
                  </p>
                  <p className="text-sm text-ink-2 wrap-anywhere" data-number-source="ad">
                    {ad.company}
                  </p>
                </div>
                <p className="text-right text-over">
                  <Metric
                    id="report.match.percent"
                    params={{ id, ad: ad.id }}
                    value={ad.percent}
                    format={formatPercent}
                    className="narrow block text-lg font-bold sm:text-xl"
                  />
                  <span
                    className="narrow block text-xs whitespace-nowrap text-ink-3"
                    data-number-source="frozen report"
                  >
                    {ad.held} of {ad.skills} skills
                    {namesFew(ad.skills) && " · names few"}
                  </span>
                </p>
              </li>
            ))}
          </ol>
          <Note>
            {named.matches.length < over && "The best of the matching ads. "}
            Named as they were when the report was made.
          </Note>
        </>
      )}
    </section>
  );
}

/** The skills that each move the most ads; an older report kept only the first. */
function NextSkills({ report: { id, payload, named } }: { report: Report }) {
  const best = payload.nextBest;
  const skills = named
    ? named.next.map((skill) => ({
        ...skill,
        metric: { id: "report.next.moved", params: { id, skill: skill.slug } },
      }))
    : best?.basis === "line"
      ? [{ ...best, metric: { id: "report.moved", params: { id } } }]
      : [];
  if (skills.length === 0) return null;
  return (
    <section aria-labelledby="next">
      <Heading id="next">One more skill</Heading>
      <ul>
        {skills.map((skill) => (
          <li
            key={skill.slug}
            className="flex items-baseline justify-between gap-4 border-b border-hairline py-3"
          >
            <span className="min-w-0 text-base font-bold wrap-anywhere sm:text-lg">
              {skill.name}
            </span>
            <span className="narrow text-lg font-bold whitespace-nowrap text-over sm:text-xl">
              +<Metric {...skill.metric} value={skill.adsMoved} />
              <span className="sr-only"> ads over the line</span>
            </span>
          </li>
        ))}
      </ul>
      <Note>More ads that would match. Each skill on its own: the gains do not add up.</Note>
    </section>
  );
}
