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
          <p className="mt-2 text-base">
            <Metric {...count("over")} className="font-bold text-over" />{" "}
            {payload.counts.over === 1 ? "ad matches" : "ads match"} these skills.{" "}
            {next?.basis === "line" ? (
              <>
                <strong className="wrap-anywhere">{nextName}</strong> would add{" "}
                <strong>
                  <Metric id="report.moved" params={{ id }} value={next.adsMoved} />
                </strong>
                .
              </>
            ) : next ? (
              <>No single skill moves another ad over the line.</>
            ) : (
              <>These skills cover everything the ads ask for.</>
            )}
          </p>
          <div className="mt-1 text-sm text-ink-2">
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad matches
            when the skills cover at least {formatPercent(70)} of what it asks for. Of{" "}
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
          <span data-number-source="definition" className="line-label report-label">
            {formatPercent(70)}
          </span>
          {/* the same two headings, on one line, as on the Field */}
          <div className="report-short pt-6 text-right text-ink-2">
            <h2 className="column-head text-left text-ink min-[1180px]:text-right">
              Short of the line
            </h2>
            <p className="flex flex-wrap items-baseline justify-end gap-x-1.5 pt-1">
              <Metric {...count("short")} className="narrow text-3xl font-bold sm:text-4xl" />
              <span className="text-xs font-semibold sm:text-sm">ads</span>
            </p>
          </div>
          <div className="report-over pt-6 text-over">
            <h2 className="column-head text-ink">Over the line</h2>
            <p className="flex flex-col items-start pt-1">
              <Metric {...count("over")} className="narrow text-display font-bold" />
              <span className="text-sm font-semibold sm:text-lg">ads match</span>
            </p>
          </div>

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
              {[9, 8, 7].map((bucket) => (
                <Band key={bucket} id={id} payload={payload} bucket={bucket} side="over" />
              ))}
            </ul>
          </section>

          <div className="report-aside">
            <section aria-labelledby="skills" className="pt-4">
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
