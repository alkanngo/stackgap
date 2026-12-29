import Link from "next/link";
import { buttonClass } from "@/components/button";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { groupsOf, Mass, Pile } from "./picture";
import { longDate } from "./words";

/**
 * Everything on this page comes from the stored report; nothing is computed from today's ads.
 * First one picture of it all against the line, then the ads and skills by name.
 */
export function ReportView({ report }: { report: Report }) {
  const { id, payload, createdAt, named } = report;
  const next = payload.nextBest;
  const retry = `/?skills=${payload.skills.map((s) => encodeURIComponent(s.slug)).join(",")}`;
  const { over } = payload.counts;
  const groups = groupsOf(report);
  // the rings, frozen with the rest
  const offered = nextSkills(report)[0];
  const count = (name: "over" | "unscored") => ({
    id: "report.count",
    params: { id, count: name },
    value: payload.counts[name],
  });
  return (
    <main data-own-line className="[print-color-adjust:exact]">
      {/*
       * One picture: the sentence and the mass short of the line, the total and the matching
       * ads past it. Where the two do not fit side by side the picture is turned, as the field
       * is: the next skills, the matches in their band, the line across and under it the groups.
       */}
      {/* the page draws its own line: one stroke, beside the tint, and as long as it */}
      <div className="split grid-rows-[auto_auto_1fr] max-lg:flex max-lg:flex-col">
        <header className="short-side col-start-1 row-start-1 pt-6 pb-8 max-lg:contents md:pt-10">
          <h1 className="text-sm font-bold max-lg:pt-4">Stack report</h1>
          <p className="text-sm text-ink-2">
            Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
          </p>
          {/* one hero, in words */}
          <p className="wide mt-3 max-w-3xl text-xl leading-tight font-extrabold sm:text-[2.25rem]">
            {over === 0 ? (
              `No ad matches ${payload.skills.length === 1 ? "this skill" : "these skills"} yet.`
            ) : (
              <>
                {payload.skills.length === 1 ? (
                  "This skill matches"
                ) : (
                  <>
                    These <span data-number-source="report">{payload.skills.length}</span> skills
                    match
                  </>
                )}{" "}
                <span className="whitespace-nowrap">
                  <Metric {...count("over")} className="text-[length:1.75em] text-over" />{" "}
                  {over === 1 ? "ad" : "ads"}.
                </span>
              </>
            )}
          </p>
          <p className="mt-2 max-w-3xl text-lg font-bold">
            {next?.basis === "line" ? (
              <>
                Learning <span className="wrap-anywhere">{next.name}</span>{" "}
                <span className="whitespace-nowrap">
                  would add <Metric id="report.moved" params={{ id }} value={next.adsMoved} />.
                </span>
              </>
            ) : next ? (
              "No single skill moves another ad over the 70% line."
            ) : (
              "They cover everything the ads ask for."
            )}
          </p>
          <ul
            aria-label="Skills in this report, with the ads asking for each"
            className="mt-4 flex flex-wrap gap-x-5 gap-y-1 max-lg:order-3"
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
          <div className="mt-4 flex flex-wrap items-start gap-2 max-lg:order-3 print:hidden">
            <LinkActions path={`/r/${id}`} />
            {/* a full page load: that is when the skills in the address are read */}
            <a href={retry} className={buttonClass("outline")}>
              Try these skills now
            </a>
          </div>
        </header>

        <section
          aria-label={
            named?.groups
              ? "Ads short of the line, by how many skills away each is"
              : "Ads short of the line, by match"
          }
          className="short-side col-start-1 row-start-2 pt-1 max-lg:order-2 max-lg:border-t-[3px] max-lg:border-ink max-lg:pr-0"
        >
          <Mass groups={groups} />
        </section>
        {/* Wide: the figure and the pile from the headline's top, and under them the skills that
            would grow it. */}
        <div className="report-past max-lg:contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-[5.75rem]">
          <div className="report-band lg:contents">
            <p className="report-head over-side flex flex-col justify-end text-xs font-semibold lg:pb-2">
              Ads that match
              <span className="block font-normal text-ink-3" data-number-source="definition">
                {formatPercent(70)} match line
              </span>
            </p>
            <div className="report-pile over-side max-lg:flex max-lg:flex-col-reverse lg:pt-1">
              <Pile n={over} more={offered?.adsMoved ?? 0} groups={groups} />
              {offered && (
                <p className="ring-label">
                  <span aria-hidden="true" className="ring-mark" />
                  <span className="font-bold text-over">
                    +
                    <Metric {...offered.metric} value={offered.adsMoved} />
                  </span>{" "}
                  with {offered.name}
                </p>
              )}
            </div>
          </div>
          <div className="report-next over-side lg:pt-10">
            <NextSkills report={report} />
          </div>
        </div>
      </div>

      {/* the matches by name and what the numbers are, in one column under the picture */}
      <div className="split max-lg:block">
        <div className="short-side pt-10 max-lg:pr-0 lg:pt-12">
          <Matches report={report} />
          <div className="mt-8 space-y-2 text-sm text-ink-2">
            <p className="max-w-prose">
              These numbers do not change. The ads were read on{" "}
              <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad matches
              when the skills cover at least{" "}
              <span data-number-source="definition">{formatPercent(70)}</span> of what it asks for.
              {!named?.groups && " This report did not keep how many skills each ad was short."}
            </p>
            <p className="max-w-prose">
              Of <Metric id="report.live" params={{ id }} value={payload.totals.liveAds} /> live
              ads,{" "}
              <Metric
                id="report.count"
                params={{ id, count: "scored" }}
                value={payload.counts.scored}
              />{" "}
              could be scored. <Metric {...count("unscored")} /> named fewer than two technologies,
              so they got no score.
            </p>
          </div>
        </div>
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
            {named.matches.map((ad) => (
              <li key={ad.id} className="flex items-start gap-4 border-b border-hairline py-3">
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
/** The skills that would add the most, best first, as they were when the report was made. */
function nextSkills({ id, payload, named }: Report) {
  const best = payload.nextBest;
  const skills = named
    ? named.next.map((skill) => ({
        ...skill,
        metric: { id: "report.next.moved", params: { id, skill: skill.slug } },
      }))
    : best?.basis === "line"
      ? [{ ...best, metric: { id: "report.moved", params: { id } } }]
      : [];
  return skills;
}

function NextSkills({ report }: { report: Report }) {
  const skills = nextSkills(report);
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
              <span className="sr-only"> more matching ads</span>
            </span>
          </li>
        ))}
      </ul>
      <Note>More ads that would match. Each skill on its own: the gains do not add up.</Note>
    </section>
  );
}
