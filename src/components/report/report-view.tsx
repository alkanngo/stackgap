import { buttonClass } from "@/components/button";
import { formatPercent } from "@/lib/format";
import { Metric } from "@/components/metric";
import type { ReportPayload } from "@/contract";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { Dots } from "./dots";
import { bandLabel } from "./snapshot";

export const longDate = (instant: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(instant));

/** Everything on this page comes from the stored payload; nothing is computed from today's ads. */
export function ReportView({ report }: { report: Report }) {
  const { id, payload, createdAt } = report;
  const next = payload.nextBest;
  const nextName = next && (payload.skills.find((s) => s.slug === next.slug)?.name ?? next.name);
  const retry = `/?skills=${payload.skills.map((s) => encodeURIComponent(s.slug)).join(",")}`;
  const count = (name: "short" | "over" | "unscored") => ({
    id: "report.count",
    params: { id, count: name },
    value: payload.counts[name],
  });
  return (
    <main data-own-line>
      <div className="report">
        <div className="report-words pt-4 pb-2">
          <h1 className="wide text-xl font-extrabold">Stack report</h1>
          <p className="mt-1 text-base font-semibold">
            Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
          </p>
          <div className="mt-1 text-sm text-ink-2">
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad is over the
            line when the skills cover at least {formatPercent(70)} of what it asks for. Of{" "}
            <Metric id="report.live" params={{ id }} value={payload.totals.liveAds} /> live ads,{" "}
            <Metric
              id="report.count"
              params={{ id, count: "scored" }}
              value={payload.counts.scored}
            />{" "}
            could be scored.
          </div>
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <LinkActions path={`/r/${id}`} />
            {/* a full page load: that is when the skills in the address are read */}
            <a href={retry} className={buttonClass("outline")}>
              Try these skills now
            </a>
          </div>
        </div>

        <div className="report-field">
          <div aria-hidden="true" className="report-line" />
          <p className="report-short flex flex-col items-end pt-2 text-right text-ink-2">
            <Metric {...count("short")} className="narrow text-display font-bold" />
            <span className="text-sm font-semibold sm:text-lg">ads short of the line</span>
          </p>
          <p className="report-over flex flex-col items-start pt-2 text-over">
            <Metric {...count("over")} className="narrow text-display font-bold" />
            <span className="text-sm font-semibold sm:text-lg">
              <span className="max-sm:sr-only">ads </span>over the line
            </span>
          </p>

          <section aria-labelledby="short-bands" className="report-bands">
            <h2 id="short-bands" className="sr-only">
              Ads short of the line, by how much of each the skills cover
            </h2>
            <ul>
              {/* nearest the line first */}
              {[6, 5, 4, 3, 2, 1, 0].map((bucket) => (
                <Band key={bucket} id={id} payload={payload} bucket={bucket} side="short" />
              ))}
            </ul>
          </section>

          <section aria-labelledby="over-bands" className="report-ahead">
            <h2 id="over-bands" className="sr-only">
              Ads over the line, by how much of each the skills cover
            </h2>
            <ul>
              {[7, 8, 9].map((bucket) => (
                <Band key={bucket} id={id} payload={payload} bucket={bucket} side="over" />
              ))}
            </ul>
          </section>

          <div className="report-aside">
            <section aria-labelledby="next" className="pt-4">
              <h2 id="next" className="wide text-base font-bold">
                Learn next
              </h2>
              {!next ? (
                <p className="mt-1 text-sm text-ink-2">
                  These skills cover everything the ads ask for.
                </p>
              ) : (
                <p className="mt-1 text-sm text-ink-2">
                  <strong className="block text-lg text-ink wrap-anywhere">+ {nextName}</strong>
                  {next.basis === "line" ? (
                    <>
                      would have moved{" "}
                      <strong className="text-over">
                        <Metric id="report.moved" params={{ id }} value={next.adsMoved} />
                      </strong>{" "}
                      more ads over the line.
                    </>
                  ) : (
                    "raises the most matches, though no single skill moves an ad over the line."
                  )}
                </p>
              )}
            </section>
            <section aria-labelledby="skills" className="pt-6">
              <h2 id="skills" className="wide text-base font-bold">
                The skills in this report
              </h2>
              <ul className="mt-1 divide-y divide-hairline">
                {payload.skills.map((skill) => (
                  <li
                    key={skill.slug}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 py-2"
                  >
                    <span className="font-semibold">{skill.name}</span>
                    <span className="text-sm text-ink-2">
                      asked for by{" "}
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
            </section>
          </div>
        </div>

        <div className="report-quiet border-t border-hairline pt-2">
          <p className="text-sm text-ink-2">
            <Metric {...count("unscored")} className="font-bold text-ink" /> more ads named fewer
            than two technologies, so they got no score.
          </p>
          <Dots n={payload.counts.unscored} side="quiet" />
        </div>
      </div>
    </main>
  );
}

function Band({
  id,
  payload,
  bucket,
  side,
}: {
  id: string;
  payload: ReportPayload;
  bucket: number;
  side: "short" | "over";
}) {
  const n = payload.histogram[bucket] ?? 0;
  return (
    <li className={`pt-3 ${side === "short" ? "text-right" : ""}`}>
      <p className="text-sm text-ink-2">
        <span className={`font-bold ${side === "over" ? "text-over" : "text-ink"}`}>
          <Metric id="report.histogram" params={{ id, bucket }} value={n} />
        </span>{" "}
        <span className="max-sm:sr-only">{n === 1 ? "ad " : "ads "}</span>
        {n === 1 ? "covers" : "cover"}{" "}
        <span data-number-source="definition" className="whitespace-nowrap">
          {formatPercent(bandLabel(bucket))}
        </span>
      </p>
      {/* the three widest bands come after the words have ended */}
      <Dots n={n} side={side} full={bucket <= 2} />
    </li>
  );
}
