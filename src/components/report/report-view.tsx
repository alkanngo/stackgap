import Link from "next/link";
import { REPORT_VERSION_2 } from "@/contract";
import { AdLink } from "@/components/field-view/ad-list";
import { sourceNote } from "@/components/source-note";
import { BEST_MATCHES, CLOSEST_ADS, LEARN_NEXT } from "@/components/list-words";
import { LanguageTag, languageName } from "@/components/language-tag";
import { Metric } from "@/components/metric";
import { withRegion } from "@/components/region-href";
import { bestStep } from "@/field/offer";
import { formatCount, formatPercent } from "@/lib/format";
import { plural } from "@/lib/plural";
import { noAdvice } from "@/lib/match/advice";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { ReplacesNote, RetryLink } from "./retry-link";
import { FULL_SKILLS } from "@/lib/match/rank";
import { frozenOf, groupsOf, Mass, Pile, pileShare, Unscored } from "./picture";
import { ReportRegion } from "./report-region";
import { longDate, regionWords, reportHref } from "./words";

/**
 * Everything on this page comes from the stored report; nothing is computed from today's ads.
 * First one picture of it all against the line, then the ads and skills by name.
 */
export function ReportView({ report }: { report: Report }) {
  const { id, payload, createdAt, named, region, madeFor, regions } = report;
  const next = payload.nextBest;
  const of = frozenOf(report);
  const { before, after } = regionWords(region);
  const retry = withRegion(
    `/?skills=${payload.skills.map((s) => encodeURIComponent(s.slug)).join(",")}`,
    region,
  );
  // With nothing to score there is no field to draw: a region can hold no such ad.
  const empty = payload.counts.scored === 0;
  const { over } = payload.counts;
  const groups = groupsOf(report);
  // the rings, frozen with the rest
  // the step the front page would ring, a skill or two together
  const offered = bestStep([
    ...nextSkills(report).map((skill) => ({
      name: skill.name,
      count: skill.adsMoved,
      number: <Metric {...skill.metric} value={skill.adsMoved} />,
    })),
    ...(named?.pairs ?? []).map((pair) => ({
      name: `${pair.first.name} and ${pair.second.name}`,
      count: pair.adsMoved,
      number: <span data-number-source="frozen report">{formatCount(pair.adsMoved)}</span>,
    })),
  ]);
  const count = (name: "over" | "scored" | "unscored") => ({
    id: "report.count",
    params: { ...of, count: name },
    value: payload.counts[name],
  });
  return (
    <main data-own-line className="[print-color-adjust:exact]">
      {/*
       * The front page's picture, frozen: the sentence and the skills, then the field with the
       * mass short of the line and, past it on the tint, the matches. Where the two do not fit
       * side by side the picture is turned, as the field is.
       */}
      <div className="report" style={{ "--pile": pileShare(over, groups) } as React.CSSProperties}>
        <header className="report-title pt-4 pb-4 md:pt-8">
          {/* from 1024 px what to do with the report stands right of its headline */}
          <div className="lg:flex lg:items-end lg:justify-between lg:gap-6">
            <div className="min-w-0">
              <h1 className="text-sm font-bold">Stack report</h1>
              <p className="text-sm text-ink-2">
                Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
              </p>
              {regions && <ReportRegion id={id} madeFor={madeFor} value={region} info={regions} />}
              {/* one hero, in words */}
              <p className="wide mt-3 text-xl leading-tight font-extrabold sm:text-[2.25rem] lg:text-[1.875rem]">
                {over === 0 ? (
                  `No ${before}ad we read${after} matches ${payload.skills.length === 1 ? "this skill" : "these skills"} yet.`
                ) : (
                  <>
                    {payload.skills.length === 1 ? (
                      "This skill matches"
                    ) : (
                      <>
                        These <span data-number-source="report">{payload.skills.length}</span>{" "}
                        skills match
                      </>
                    )}{" "}
                    {/* A box of its own: WebKit does not wrap before an inline `nowrap` that is over
                        by no more than the space before it. */}
                    <span className="inline-block whitespace-nowrap">
                      <Metric {...count("over")} className="text-[length:1.75em] text-over" /> of{" "}
                      <Metric {...count("scored")} />
                    </span>{" "}
                    scored {before}ads{after}.
                  </>
                )}
              </p>
              {/* for whoever was sent here */}
              <p className="mt-2 max-w-3xl text-sm text-ink-2">
                Stackgap reads live tech job ads and shows which ones a set of skills matches.{" "}
                {sourceNote(payload.totals.bySource.platsbanken > 0)}{" "}
                <Link
                  href={withRegion("/", region)}
                  className="font-semibold text-ink underline underline-offset-4"
                >
                  Try your own.
                </Link>
              </p>
            </div>
            <div className="mt-2 shrink-0 print:hidden">
              <LinkActions path={reportHref(id, region, madeFor)}>
                <RetryLink href={retry} skills={payload.skills.map((skill) => skill.slug)} />
              </LinkActions>
            </div>
          </div>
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
                    params={{ ...of, skill: skill.slug }}
                    value={skill.ads}
                  />{" "}
                  {plural(skill.ads, "ad", "ads")}
                </span>
              </li>
            ))}
          </ul>
        </header>

        {empty && (
          <p className="report-next py-3 text-sm font-semibold">
            No {before}ad{after} names two or more of the technologies we track, so there is nothing
            to score.
          </p>
        )}
        {!empty && (
          <>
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
                    An ad matches when the skills are{" "}
                    <span data-number-source="definition">{formatPercent(70)}</span> of those it
                    asks for. <span className="line-weigh">Must-haves weigh most.</span>
                  </span>
                </p>
                {over === 0 ? (
                  <div className="report-none">
                    {named?.groups && named.groups.one > 0 && (
                      <p className="text-sm">
                        <Metric
                          id="report.reach"
                          params={{ ...of, group: "one" }}
                          value={named.groups.one}
                          className="font-bold"
                        />{" "}
                        {named.groups.one === 1 ? "ad is" : "ads are"}{" "}
                        <span data-number-source="definition">1 skill</span> away
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </section>

            <div className="report-pile">
              {over > 0 && (
                <p aria-hidden="true" className="report-head-match">
                  match
                </p>
              )}
              {over === 0 && <p className="nothing-over">Nothing over the line yet</p>}
              <Pile n={over} groups={groups} />
            </div>

            <section
              aria-label={
                named?.groups
                  ? "Ads short of the line, by how many skills away each is"
                  : "Ads short of the line, by match"
              }
              className="report-mass"
            >
              <Mass
                groups={groups}
                ringed={offered?.count ?? 0}
                rings={named?.rings}
                label={
                  offered && (
                    <span className="report-ring">
                      <span aria-hidden="true" className="ring-mark" />
                      <span className="font-bold text-over">{offered.number}</span> would cross with{" "}
                      {offered.name}
                    </span>
                  )
                }
              />
            </section>

            {payload.counts.unscored > 0 && (
              <section aria-label="Ads without a score" className="report-far">
                <p className="text-xs text-ink-2">
                  <Metric {...count("unscored")} />{" "}
                  {plural(
                    payload.counts.unscored,
                    "more ad names fewer than two skills, so it has no score",
                    "more ads name fewer than two skills, so they have no score",
                  )}
                </p>
                <Unscored n={payload.counts.unscored} groups={groups} />
              </section>
            )}

            <div className="report-matches">
              <Matches report={report} />
            </div>
          </>
        )}

        <div className="report-notes space-y-2 pt-4 pb-6 text-sm text-ink-2">
          {!next && over > 0 && <p>These skills cover everything the ads ask for.</p>}
          <p className="max-w-prose">
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad matches
            when the skills are <span data-number-source="definition">{formatPercent(70)}</span> of
            those it asks for. Must-haves weigh most.
            {!named?.groups && " This report did not keep how many skills each ad was short."}
          </p>
          <p className="max-w-prose">
            Of <Metric id="report.live" params={of} value={payload.totals.liveAds} /> live {before}
            {plural(payload.totals.liveAds, "ad", "ads")}
            {after}, <Metric {...count("scored")} /> could be scored.{" "}
            <Metric {...count("unscored")} /> named fewer than two technologies, so{" "}
            {plural(payload.counts.unscored, "it", "they")} got no score.
          </p>
        </div>
      </div>
    </main>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="pt-2 text-sm text-ink-3">{children}</p>;
}

/** How many matches the panel names: as the front page, about as high as the mass beside it. */
const MATCHES_SHOWN = 4;

function Matches({ report }: { report: Report }) {
  const { payload, named } = report;
  const of = frozenOf(report);
  const { over } = payload.counts;
  const none = over === 0;
  const ads: (NonNullable<typeof named>["matches"][number] & { missing?: string[] })[] =
    (none ? named?.closest : named?.matches.slice(0, MATCHES_SHOWN)) ?? [];
  return (
    <section aria-labelledby="matches">
      <h2 id="matches" className="result-head">
        {none ? CLOSEST_ADS : BEST_MATCHES}
      </h2>
      {ads.length === 0 ? (
        <Note>
          {named?.withdrawn
            ? "The ads this report named have since been removed."
            : none
              ? named?.closest
                ? "No ad short of the line names any of these skills."
                : "This report kept no closest ads."
              : "This report was made before reports kept the names of ads, so it lists none."}
        </Note>
      ) : (
        <>
          <ul aria-label={none ? CLOSEST_ADS : BEST_MATCHES} className="best-list">
            {ads.map((ad) => (
              <li key={ad.id} className="border-b border-hairline">
                <AdLink
                  region={report.region}
                  ad={{
                    id: ad.id,
                    title: ad.title,
                    company: ad.company,
                    percent: ad.percent,
                    skills: { matched: ad.held, asked: ad.skills },
                  }}
                  best
                  figure={
                    none ? undefined : (
                      <Metric
                        id="report.match.percent"
                        params={{ ...of, ad: ad.id }}
                        value={ad.percent}
                        format={formatPercent}
                      />
                    )
                  }
                  note={
                    ad.missing ? (
                      <span className="result-missing">
                        Missing{" "}
                        <span data-number-source="skill names">{ad.missing.join(", ")}</span>
                      </span>
                    ) : (
                      languageName(ad.language) && (
                        <span className="block">
                          <LanguageTag language={ad.language} />
                        </span>
                      )
                    )
                  }
                />
              </li>
            ))}
          </ul>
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
function nextSkills(report: Report) {
  const { payload, named } = report;
  const of = frozenOf(report);
  const best = payload.nextBest;
  const skills = named
    ? named.next.map((skill) => ({
        ...skill,
        metric: { id: "report.next.moved", params: { ...of, skill: skill.slug } },
      }))
    : best?.basis === "line"
      ? [{ ...best, metric: { id: "report.moved", params: of } }]
      : [];
  return skills;
}

function NextSkills({ report }: { report: Report }) {
  const skills = nextSkills(report);
  const pairs = report.named?.pairs ?? [];
  if (skills.length === 0 && pairs.length === 0) {
    // Reports made before pairs were kept can only speak of single skills.
    if (report.payload.counts.over === 0 && report.named?.pairs) {
      return (
        <p className="py-3 text-sm font-semibold" data-number-source="skill names">
          {noAdvice(
            report.payload.skills.map((skill) => skill.name),
            "report",
          )}
        </p>
      );
    }
    return report.payload.nextBest ? (
      <p className="py-3 text-sm font-semibold">
        No single skill moves another ad over the{" "}
        <span data-number-source="definition">{formatPercent(70)}</span> line.
      </p>
    ) : null;
  }
  // each row opens the front page with the report's skills and the ones it names
  const have = report.payload.skills.map((skill) => skill.slug);
  const singles = skills.map((skill) => ({
    slugs: [skill.slug],
    name: skill.name,
    count: skill.adsMoved,
    number: <Metric {...skill.metric} value={skill.adsMoved} />,
  }));
  const together = pairs.map(({ first, second, adsMoved }) => ({
    slugs: [first.slug, second.slug],
    name: `${first.name} and ${second.name}`,
    count: adsMoved,
    number: <span data-number-source="frozen report">{formatCount(adsMoved)}</span>,
  }));
  // as on the front page: where two together are the best on offer, they lead; so the step that
  // is ringed is always first
  const ringed = bestStep([...singles, ...together]);
  const steps =
    ringed && ringed.slugs.length > 1 ? [...together, ...singles] : [...singles, ...together];
  return (
    <section aria-labelledby="next">
      <h2 id="next">{LEARN_NEXT}</h2>
      {/* SPEC 11.4; a version 1 report counted every ad */}
      <p className="text-xs text-ink-3" data-number-source="definition">
        {report.payload.version === REPORT_VERSION_2 &&
          `Counted among ads that name ${FULL_SKILLS} skills or more. `}
        It counts ads; it does not know your field or what you want to work with.
        <ReplacesNote skills={have} />
      </p>
      <ul>
        {steps.map(({ slugs, name, count, number }) => (
          <li key={slugs.join(" ")}>
            <a
              href={withRegion(
                `/?skills=${[...have, ...slugs].map(encodeURIComponent).join(",")}`,
                report.region,
              )}
            >
              <span className="sr-only">Try with </span>
              <span className="report-step-name min-w-0 text-sm font-bold lg:text-base">
                {name}
              </span>{" "}
              <span className="narrow font-bold lg:text-lg">
                <span className="text-over">+{number}</span> <span className="sr-only">more </span>
                {plural(count, "ad", "ads")}
              </span>
              {slugs.length > 1 && <span className="text-xs text-ink-2">Two together</span>}
            </a>
          </li>
        ))}
      </ul>
      <p className="sr-only">
        More ads that would match. Each line on its own: the gains do not add up.
      </p>
    </section>
  );
}
