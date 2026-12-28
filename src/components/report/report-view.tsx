import Link from "next/link";
import { buttonClass } from "@/components/button";
import { Metric } from "@/components/metric";
import type { ReportPayload } from "@/contract";
import { formatPercent } from "@/lib/format";
import type { Report, ReportNamed } from "@/server/reports";
import { Dots } from "./dots";
import { LinkActions } from "./link-actions";
import { bandLabel } from "./snapshot";
import { longDate } from "./words";

/**
 * Everything on this page comes from the stored report; nothing is computed from today's ads.
 * It all stands on one side of the page's line or the other.
 */
export function ReportView({ report }: { report: Report }) {
  const { id, payload, createdAt, named } = report;
  const next = payload.nextBest;
  const retry = `/?skills=${payload.skills.map((s) => encodeURIComponent(s.slug)).join(",")}`;
  const count = (name: "short" | "over" | "unscored") => ({
    id: "report.count",
    params: { id, count: name },
    value: payload.counts[name],
  });
  return (
    <main className="[print-color-adjust:exact]">
      {/* On a phone the line starts at the totals: what is above and below them covers it. */}
      <header className="split pt-6 pb-8 max-sm:block max-sm:bg-surface md:pt-10">
        <div className="short-side max-sm:pr-0">
          <h1 className="text-sm font-bold">Stack report</h1>
          <p className="text-sm text-ink-2">
            Frozen on <time dateTime={createdAt}>{longDate(createdAt)}</time>
          </p>
          <p className="wide mt-3 max-w-3xl text-xl font-extrabold">
            <Metric {...count("over")} className="text-over" />{" "}
            {payload.counts.over === 1 ? "ad matches" : "ads match"} these skills.{" "}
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
        </div>
      </header>

      <Field id={id} payload={payload} />

      <Matches id={id} over={payload.counts.over} named={named} />

      {named && named.next.length > 0 && (
        <section aria-labelledby="next" className="mt-10">
          <Heads id="next" title="One more skill" over="More ads" />
          <ul>
            {named.next.map((skill) => (
              <li key={skill.slug} className="split border-b border-hairline">
                <p className="short-side py-3 text-base font-bold wrap-anywhere sm:text-lg">
                  {skill.name}
                </p>
                <p className="over-side py-3 text-over">
                  <span className="narrow text-lg font-bold sm:text-xl">
                    +
                    <Metric
                      id="report.next.moved"
                      params={{ id, skill: skill.slug }}
                      value={skill.adsMoved}
                    />
                  </span>
                  <span className="sr-only"> ads over the line</span>
                </p>
              </li>
            ))}
          </ul>
          <Short>Each skill on its own, on top of those above. The gains do not add up.</Short>
        </section>
      )}

      <div className="split pt-10 pb-8 max-sm:block max-sm:bg-surface">
        <div className="short-side max-sm:pr-0 max-w-prose space-y-2 text-sm text-ink-2">
          <p>
            These numbers do not change. The ads were read on{" "}
            <time dateTime={payload.dataDate}>{longDate(payload.dataDate)}</time>. An ad matches
            when the skills cover at least{" "}
            <span data-number-source="definition">{formatPercent(70)}</span> of what it asks for.
          </p>
          <p>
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

function Heads({ id, title, over }: { id: string; title: string; over: string }) {
  return (
    <div className="split items-end border-b border-ink">
      <h2 id={id} className="short-side wide pb-2 text-lg font-bold">
        {title}
      </h2>
      <p aria-hidden="true" className="over-side pb-2 text-sm text-ink-3">
        {over}
      </p>
    </div>
  );
}

function Short({ children }: { children: React.ReactNode }) {
  return (
    <div className="split">
      <p className="short-side pt-2 text-sm text-ink-3">{children}</p>
    </div>
  );
}

/** Every scored ad as a dot, on its side of the line. */
function Field({ id, payload }: { id: string; payload: ReportPayload }) {
  const { over, short } = payload.counts;
  // The ads over the line are the point: their dots are as large as their number allows.
  const pitch = over <= 60 ? 14 : over <= 250 ? 10 : over <= 900 ? 7 : 5;
  const band = (bucket: number) => ({ id, bucket, n: payload.histogram[bucket] ?? 0 });
  return (
    <section aria-label="Every scored ad, by how much of it the skills cover">
      <div className="split items-end">
        <h2 className="short-side text-right text-ink-2">
          <Metric
            id="report.count"
            params={{ id, count: "short" }}
            value={short}
            className="narrow block text-xl font-bold"
          />
          <span className="text-sm font-semibold sm:text-lg">short of the line</span>
        </h2>
        <h2 className="over-side text-over">
          <Metric
            id="report.count"
            params={{ id, count: "over" }}
            value={over}
            className="narrow block text-display font-bold"
          />
          <span className="text-sm font-semibold sm:text-lg">over the line</span>
        </h2>
      </div>
      <div className="split">
        {/* nearest the line first */}
        <ul className="short-side">
          {[6, 5].map((bucket) => (
            <Band key={bucket} {...band(bucket)} side="short" pitch={6} tone="short" />
          ))}
        </ul>
        <ul className="over-side">
          {[9, 8, 7].map((bucket) => (
            <Band key={bucket} {...band(bucket)} side="over" pitch={pitch} tone="over" />
          ))}
        </ul>
      </div>
      <div className="split">
        <ul aria-label="Further below the line" className="short-side">
          {[4, 3, 2, 1, 0].map((bucket) => (
            <Band key={bucket} {...band(bucket)} side="short" pitch={2.5} tone="quiet" />
          ))}
        </ul>
      </div>
    </section>
  );
}

function Band({
  id,
  bucket,
  n,
  side,
  pitch,
  tone,
}: {
  id: string;
  bucket: number;
  n: number;
  side: "short" | "over";
  pitch: number;
  tone: "over" | "short" | "quiet";
}) {
  return (
    <li className={`pt-2 ${side === "short" ? "text-right" : ""}`}>
      <p className={`${tone === "quiet" ? "text-xs text-ink-3" : "text-sm text-ink-2"}`}>
        <span className={`font-bold ${side === "over" ? "text-over" : ""}`}>
          <Metric id="report.histogram" params={{ id, bucket }} value={n} />
        </span>{" "}
        <span className="max-sm:sr-only">{n === 1 ? "ad " : "ads "}</span>
        {n === 1 ? "covers" : "cover"}{" "}
        <span data-number-source="definition" className="whitespace-nowrap">
          {formatPercent(bandLabel(bucket))}
        </span>
      </p>
      <Dots n={n} side={side} pitch={pitch} tone={tone} />
    </li>
  );
}

function Matches({ id, over, named }: { id: string; over: number; named: ReportNamed | null }) {
  if (over === 0) return null;
  if (!named) {
    return (
      <Short>This report was made before reports kept the names of ads, so it lists none.</Short>
    );
  }
  return (
    <section aria-labelledby="matches" className="mt-10">
      <Heads id="matches" title="Best matches" over="Match" />
      <ol>
        {named.matches.map((ad) => (
          <li key={ad.id} className="split border-b border-hairline">
            <div className="short-side py-3">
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
            <p className="over-side py-3 text-over">
              <Metric
                id="report.match.percent"
                params={{ id, ad: ad.id }}
                value={ad.percent}
                format={formatPercent}
                className="narrow block text-lg font-bold sm:text-xl"
              />
              <span className="narrow block text-xs text-ink-3" data-number-source="frozen report">
                {ad.held} of {ad.skills} skills
              </span>
            </p>
          </li>
        ))}
      </ol>
      <Short>
        {named.matches.length < over && "The best of the matching ads. "}
        Named as they were when the report was made.
      </Short>
    </section>
  );
}
