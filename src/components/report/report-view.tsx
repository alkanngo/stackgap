import { buttonClass } from "@/components/button";
import { formatPercent } from "@/lib/format";
import { Metric } from "@/components/metric";
import type { ReportPayload } from "@/contract";
import type { Report } from "@/server/reports";
import { LinkActions } from "./link-actions";
import { bandLabel, snapshot } from "./snapshot";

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
  return (
    <main data-own-line>
      <div className="split">
        <div className="col-span-2 pt-4 md:col-span-1 md:col-start-1 md:row-start-1 md:max-w-md md:self-end md:pb-4">
          <h1 className="wide text-xl font-extrabold">Stack report</h1>
          <p className="mt-1 text-base font-semibold">
            Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
          </p>
          <p className="text-sm text-ink-2">
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>.
          </p>
        </div>
        <p className="short-side col-start-1 row-start-2 flex flex-col items-end self-end pt-4 pb-2 text-right text-ink-2 md:row-start-1 md:justify-self-end md:pb-4">
          <Metric
            id="report.count"
            params={{ id, count: "short" }}
            value={payload.counts.short}
            className="narrow text-display font-bold"
          />
          <span className="text-sm font-semibold md:text-lg">ads short of the line</span>
        </p>
        <p className="over-side on-line col-start-2 row-start-2 flex flex-col items-start justify-end pt-4 pb-2 text-over md:row-start-1 md:pb-4">
          <Metric
            id="report.count"
            params={{ id, count: "over" }}
            value={payload.counts.over}
            className="narrow text-display font-bold"
          />
          <span className="text-sm font-semibold md:text-lg">
            <span className="max-md:sr-only">ads </span>over the line
          </span>
        </p>
      </div>

      <Field id={id} payload={payload} />

      <div className="split border-t border-hairline">
        <section aria-labelledby="skills" className="short-side py-5">
          <h2 id="skills" className="wide text-base font-bold">
            The skills in this report
          </h2>
          <ul className="mt-2 max-w-md divide-y divide-hairline">
            {payload.skills.map((skill) => (
              <li key={skill.slug} className="flex items-baseline justify-between gap-3 py-2">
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
        <section aria-labelledby="next" className="over-side on-line py-5">
          <h2 id="next" className="wide text-base font-bold">
            Learn next
          </h2>
          {!next ? (
            <p className="mt-2 text-sm text-ink-2">
              These skills cover everything the ads ask for.
            </p>
          ) : next.basis === "line" ? (
            <p className="mt-2 text-sm text-ink-2">
              <strong className="block text-lg text-ink wrap-anywhere">+ {nextName}</strong>
              would have moved{" "}
              <strong className="text-over">
                <Metric id="report.moved" params={{ id }} value={next.adsMoved} />
              </strong>{" "}
              more ads over the line.
            </p>
          ) : (
            <p className="mt-2 text-sm text-ink-2">
              <strong className="block text-lg text-ink wrap-anywhere">+ {nextName}</strong>
              raises the most matches, though no single skill moves an ad over the line.
            </p>
          )}
        </section>
      </div>

      <div className="split border-t border-hairline">
        <div className="short-side flex flex-col items-start gap-4 py-5">
          <LinkActions path={`/r/${id}`} />
          {/* a full page load: that is when the skills in the address are read */}
          <a href={retry} className={buttonClass("outline")}>
            Try these skills now
          </a>
          <p className="max-w-prose text-sm text-ink-3">
            An ad is over the line when the skills cover at least {formatPercent(70)} of what it
            asks for. Of <Metric id="report.live" params={{ id }} value={payload.totals.liveAds} />{" "}
            live ads,{" "}
            <Metric
              id="report.count"
              params={{ id, count: "scored" }}
              value={payload.counts.scored}
            />{" "}
            could be scored.
          </p>
        </div>
      </div>
    </main>
  );
}

function Field({ id, payload }: { id: string; payload: ReportPayload }) {
  const sizes = [
    { ...snapshot(payload.histogram, 1216, 380), className: "max-md:hidden" },
    { ...snapshot(payload.histogram, 358, 420), className: "md:hidden" },
  ];
  return (
    <section aria-labelledby="field" className="relative isolate pt-3 pb-6">
      <div aria-hidden="true" className="field-line bottom-0 h-auto!" />
      <h2 id="field" className="max-w-[65%] text-sm font-bold">
        Scored ads by how much of each the skills cover
      </h2>
      <div className="relative">
        {sizes.map((s) => (
          <svg
            key={s.width}
            viewBox={`0 0 ${s.width} ${s.height}`}
            aria-hidden="true"
            className={`mt-3 block w-full ${s.className}`}
          >
            <path
              d={s.short}
              stroke="var(--dot-short)"
              strokeWidth={s.dot}
              strokeLinecap="round"
              fill="none"
            />
            <path
              d={s.over}
              stroke="var(--over-dot)"
              strokeWidth={s.dot}
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        ))}
        <ol className="grid grid-cols-10 border-t border-ink pt-1 text-center text-xs">
          {payload.histogram.map((count, bucket) => (
            <li key={bucket} className={bucket >= 7 ? "text-over" : "text-ink-2"}>
              <span className="block font-bold">
                <Metric id="report.histogram" params={{ id, bucket }} value={count} />
                <span className="sr-only"> ads cover </span>
              </span>
              <span data-number-source="definition" className="narrow block whitespace-nowrap">
                <span className="max-md:hidden">{formatPercent(bandLabel(bucket))}</span>
                <span className="md:hidden">{bucket * 10}</span>
                <span className="sr-only md:hidden"> to {bandLabel(bucket)} percent</span>
              </span>
            </li>
          ))}
        </ol>
        <p aria-hidden="true" className="mt-1 text-xs text-ink-3 md:hidden">
          Columns in steps of ten per cent, from the lowest match.
        </p>
      </div>
      <p className="mt-4 max-w-[65%] text-sm text-ink-2">
        <Metric
          id="report.count"
          params={{ id, count: "unscored" }}
          value={payload.counts.unscored}
        />{" "}
        more ads named fewer than two technologies, so they got no score.
      </p>
    </section>
  );
}
