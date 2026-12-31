"use client";

/** The Hacker News view's headline and its table of what rose and fell. */
import type { HnData, HnMover } from "@/app/trends/hn-data";
import { Metric } from "@/components/metric";
import { PAGE_TITLE } from "@/components/page-header";
import { formatPercent } from "@/lib/format";
import { HN_MIN_POSTS, hnPeriodName, type Period } from "./hn-model";
import { MineDot, MineKey } from "./mine";
import {
  fold,
  LEAD_MIN_AFTER,
  LEAD_MIN_BEFORE,
  percent,
  pickMovers,
  points,
  scaleTop,
} from "./model";
import { ChartToggle, Track } from "./mover";
import styles from "./trends.module.css";

const growthParams = (slug: string, before: Period, after: Period) => ({
  skill: slug,
  from: before.from,
  to: before.to,
  since: after.from,
  until: after.to,
});

export function HnLead({ data, nameOf }: { data: HnData; nameOf: (slug: string) => string }) {
  const { lead, periods } = data;
  return (
    <header data-testid="lead" className="pt-4 md:pt-6">
      {lead && periods ? (
        <>
          <h1 className={PAGE_TITLE}>
            {nameOf(lead.slug)} grew{" "}
            <Metric
              id="trend.hn.growth"
              params={growthParams(lead.slug, periods.before, periods.after)}
              value={lead.multiple}
              format={fold}
            />{" "}
            in Hacker News hiring posts
          </h1>
          <p className="mt-2 max-w-prose text-sm text-pretty text-ink-2 md:text-base">
            It is in{" "}
            <Metric
              id="trend.hn.period.share"
              params={{ skill: lead.slug, ...periods.after }}
              value={lead.after}
              format={percent}
            />{" "}
            of posts from <span data-number-source="period">{hnPeriodName(periods.after)}</span>, up
            from{" "}
            <Metric
              id="trend.hn.period.share"
              params={{ skill: lead.slug, ...periods.before }}
              value={lead.before}
              format={percent}
            />{" "}
            in <span data-number-source="period">{hnPeriodName(periods.before)}</span>.
            <sup aria-hidden="true">*</sup>
          </p>
        </>
      ) : (
        <h1 className={PAGE_TITLE}>What Hacker News hiring posts ask for</h1>
      )}
    </header>
  );
}

export function HnMovers({
  data,
  nameOf,
  dotted,
  dotWords,
  slots,
  full,
  onAdd,
  onRemove,
}: {
  data: HnData;
  nameOf: (slug: string) => string;
  /** The skills that get a dot, and what the dot says of them. */
  dotted: ReadonlySet<string>;
  dotWords: string;
  slots: ReadonlyMap<string, number>;
  full: boolean;
  onAdd: (slug: string, toggle: Element) => void;
  onRemove: (slug: string, toggle: Element) => void;
}) {
  const { periods, movers, lead } = data;
  if (!periods) return null;
  const { before, after } = periods;
  const past = hnPeriodName(before);
  const now = hnPeriodName(after);
  const { rose, fell } = pickMovers(movers, lead?.slug ?? null);
  const top = scaleTop(Math.max(0, ...[...rose, ...fell].flatMap((m) => [m.before, m.after])));

  const share = (m: HnMover, period: Period, value: number) => (
    <Metric
      id="trend.hn.period.share"
      params={{ skill: m.slug, ...period }}
      value={value}
      format={percent}
    />
  );
  const row = (m: HnMover) => {
    const name = nameOf(m.slug);
    const own = dotted.has(m.slug);
    return (
      <li key={m.slug} data-mover={m.slug} data-two className={styles.row}>
        <ChartToggle
          name={name}
          slot={slots.get(m.slug)}
          own={own ? dotWords : null}
          full={full}
          onAdd={(toggle) => onAdd(m.slug, toggle)}
          onRemove={(toggle) => onRemove(m.slug, toggle)}
        />
        <span className={`${styles.name} leading-tight font-semibold`}>
          {own && <MineDot words={dotWords} />}
          <span data-name>{name}</span>
        </span>
        <Track before={m.before} now={m.after} top={top} />
        <span className={styles.then}>
          <span className="sr-only">{past}: </span>
          {share(m, before, m.before)}
        </span>
        <span aria-hidden="true" className={styles.arrow}>
          →
        </span>
        <span className={styles.now}>
          <span className="sr-only">{now}: </span>
          {share(m, after, m.after)}
        </span>
        <span className={styles.change}>
          <span className="sr-only">Change in points: </span>
          <Metric
            id="trend.hn.change"
            params={growthParams(m.slug, before, after)}
            value={m.change}
            format={points}
          />
        </span>
      </li>
    );
  };

  return (
    <section id="movers" aria-labelledby="movers-title" className="mt-10">
      <h2 id="movers-title" className="text-base font-bold">
        What rose and what fell
      </h2>
      <p data-testid="movers-rule" className="mt-1 max-w-prose text-sm text-ink-2">
        <span data-number-source="period">{past}</span>, the first full year, against the last four
        full quarters, <span data-number-source="period">{now}</span>. Only skills named in at least{" "}
        <span data-number-source="definition">{HN_MIN_POSTS}</span> posts in one of the two.
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-ink-2 lg:text-sm">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className={styles.keyStart} />{" "}
          <span data-number-source="period">{past}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className={styles.keyEnd} /> last four quarters
        </span>
        {dotted.size > 0 && <MineKey words={dotWords} />}
      </p>
      <div aria-hidden="true" data-two className={`${styles.row} ${styles.heads}`}>
        <span className={styles.track} data-number-source="axis scale">
          {Array.from({ length: Math.round(top * 10) + 1 }, (_, i) => i / 10).map((t) => (
            <span key={t} className={styles.tick} style={{ left: `${(t / top) * 100}%` }}>
              {formatPercent(Math.round(t * 100))}
            </span>
          ))}
        </span>
        <span className={styles.then} data-number-source="period">
          {past}
        </span>
        <span className={styles.now}>Last four</span>
        <span className={styles.change}>Points</span>
      </div>
      {(
        [
          ["Rose", rose],
          ["Fell", fell],
        ] as const
      ).map(([title, list]) => (
        <div key={title}>
          <h3 className="mt-3 border-b border-ink pb-1 text-sm font-bold">{title}</h3>
          <ul>{list.map(row)}</ul>
        </div>
      ))}
      {lead && (
        <p data-testid="lead-rule" className="mt-2 max-w-prose text-xs text-ink-3 lg:text-sm">
          * The largest multiple among skills in at least{" "}
          <span data-number-source="definition">{LEAD_MIN_BEFORE * 100}%</span> of posts then and{" "}
          <span data-number-source="definition">{LEAD_MIN_AFTER * 100}%</span> now.
        </p>
      )}
    </section>
  );
}
