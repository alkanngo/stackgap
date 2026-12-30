import Link from "next/link";
import { buttonClass } from "@/components/button";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { NO_ADVICE } from "@/lib/match/advice";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { groupsOf, Mass, Pile, pileShare, Unscored } from "./picture";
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
       * The front page's picture, frozen: the sentence and the skills, then the field with the
       * mass short of the line and, past it on the tint, the matches. Where the two do not fit
       * side by side the picture is turned, as the field is.
       */}
      <div
        className="report"
        style={
          { "--pile": pileShare(over + (offered?.adsMoved ?? 0), groups) } as React.CSSProperties
        }
      >
        <header className="report-title pt-4 pb-4 md:pt-8">
          <h1 className="text-sm font-bold">Stack report</h1>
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
          <ul
            aria-label="Skills in this report, with the ads asking for each"
            className="mt-3 flex flex-wrap gap-x-5 gap-y-1"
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
        </header>

        <div className="report-next">
          <NextSkills report={report} />
        </div>

        <section aria-label="Ads that match" className="report-band">
          <div className="report-figure">
            <p className="report-line">
              <span className="line-name">
                <span data-number-source="definition">{formatPercent(70)}</span> match line
              </span>{" "}
              <span className="report-rule">
                You match an ad when you cover{" "}
                <span data-number-source="definition">{formatPercent(70)}</span> of it.{" "}
                <span className="line-weigh">Must-haves weigh most.</span>
              </span>
            </p>
            {over === 0 ? (
              <div className="report-none">
                {named?.groups && named.groups.one > 0 && (
                  <p className="text-sm">
                    <Metric
                      id="report.reach"
                      params={{ id, group: "one" }}
                      value={named.groups.one}
                      className="font-bold"
                    />{" "}
                    {named.groups.one === 1 ? "ad is" : "ads are"} 1 skill away
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </section>

        <div className="report-pile">
          <p aria-hidden="true" className="report-head-match">
            you match
          </p>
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
          <Pile n={over} more={offered?.adsMoved ?? 0} groups={groups} />
        </div>

        <section
          aria-label={
            named?.groups
              ? "Ads short of the line, by how many skills away each is"
              : "Ads short of the line, by match"
          }
          className="report-mass"
        >
          <Mass groups={groups} />
        </section>

        {payload.counts.unscored > 0 && (
          <section aria-label="Ads without a score" className="report-far">
            <p className="text-xs text-ink-2">
              <Metric {...count("unscored")} /> more ads name fewer than two skills, so they have no
              score
            </p>
            <Unscored n={payload.counts.unscored} groups={groups} />
          </section>
        )}

        <div className="report-matches">
          <Matches report={report} />
        </div>

        <div className="report-actions flex flex-wrap items-start gap-2 py-4 print:hidden">
          <LinkActions path={`/r/${id}`} />
          {/* a full page load: that is when the skills in the address are read */}
          <a href={retry} className={buttonClass("outline")}>
            Try these skills now
          </a>
        </div>

        <div className="report-notes space-y-2 pt-4 pb-6 text-sm text-ink-2">
          {!next && over > 0 && <p>These skills cover everything the ads ask for.</p>}
          <p className="max-w-prose">
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. You match an ad
            when you cover <span data-number-source="definition">{formatPercent(70)}</span> of it.
            Must-haves weigh most.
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
        </div>
      </div>
    </main>
  );
}

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="wide border-b border-ink pb-1 text-base font-bold">
      {children}
    </h2>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="pt-2 text-sm text-ink-3">{children}</p>;
}

/** How many matches the panel names: as the front page, about as high as the mass beside it. */
const MATCHES_SHOWN = 4;

function Matches({ report: { id, payload, named } }: { report: Report }) {
  const { over } = payload.counts;
  const none = over === 0;
  const ads: (NonNullable<typeof named>["matches"][number] & { missing?: string[] })[] =
    (none ? named?.closest : named?.matches.slice(0, MATCHES_SHOWN)) ?? [];
  return (
    <section aria-labelledby="matches">
      <Heading id="matches">{none ? "Closest ads" : "Best matches"}</Heading>
      {ads.length === 0 ? (
        <Note>
          {none
            ? named?.closest
              ? "No ad short of the line names any of these skills."
              : "This report kept no closest ads."
            : "This report was made before reports kept the names of ads, so it lists none."}
        </Note>
      ) : (
        <>
          <ol>
            {ads.map((ad) => (
              <li key={ad.id} className="flex items-start gap-3 border-b border-hairline py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug font-bold wrap-anywhere">
                    <Link
                      href={`/jobs/${encodeURIComponent(ad.id)}`}
                      prefetch={false}
                      data-number-source="ad title"
                      className="inline-block py-1 underline-offset-4 hover:underline"
                    >
                      {ad.title}
                    </Link>
                  </p>
                  <p className="text-sm text-ink-2 wrap-anywhere" data-number-source="ad">
                    {ad.company}
                  </p>
                  {ad.missing && (
                    <p className="text-sm text-ink-2">
                      Missing <span data-number-source="skill names">{ad.missing.join(", ")}</span>
                    </p>
                  )}
                </div>
                <p className={`text-right ${none ? "text-ink" : "text-over"}`}>
                  {none ? (
                    <span
                      className="narrow block text-lg font-bold"
                      data-number-source="frozen report"
                    >
                      {formatPercent(ad.percent)}
                    </span>
                  ) : (
                    <Metric
                      id="report.match.percent"
                      params={{ id, ad: ad.id }}
                      value={ad.percent}
                      format={formatPercent}
                      className="narrow block text-lg font-bold"
                    />
                  )}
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
            {!none && ads.length < over && "The best of the matching ads. "}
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
  const pairs = report.named?.pairs ?? [];
  if (skills.length === 0 && pairs.length === 0) {
    // Reports made before pairs were kept can only speak of single skills.
    if (report.payload.counts.over === 0 && report.named?.pairs) {
      return <p className="py-3 text-sm font-semibold">{NO_ADVICE}</p>;
    }
    return report.payload.nextBest ? (
      <p className="py-3 text-sm font-semibold">
        No single skill moves another ad over the{" "}
        <span data-number-source="definition">{formatPercent(70)}</span> line.
      </p>
    ) : null;
  }
  const row = (key: string, name: string, gain: React.ReactNode) => (
    <li key={key}>
      <span className="min-w-0 text-sm font-bold lg:text-base">{name}</span>
      <span className="narrow font-bold text-over lg:text-lg">
        +{gain}
        <span className="sr-only"> more matching ads</span>
      </span>
    </li>
  );
  const group = (id: string, title: string, rows: React.ReactNode) => (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>{rows}</ul>
    </section>
  );
  return (
    <>
      {skills.length > 0 &&
        group(
          "next",
          "One skill",
          skills.map((skill) =>
            row(skill.slug, skill.name, <Metric {...skill.metric} value={skill.adsMoved} />),
          ),
        )}
      {pairs.length > 0 &&
        group(
          "together",
          "Two together",
          pairs.map(({ first, second, adsMoved }) =>
            row(
              `${first.slug} ${second.slug}`,
              `${first.name} and ${second.name}`,
              <span data-number-source="frozen report">{formatCount(adsMoved)}</span>,
            ),
          ),
        )}
      <p className="sr-only">
        More ads that would match. Each line on its own: the gains do not add up.
      </p>
    </>
  );
}
