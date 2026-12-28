"use client";

import type { Comparison, Mover, TrendsData } from "@/app/trends/data";
import { formatDate } from "@/components/jobs/model";
import { Metric } from "@/components/metric";
import { PAGE_TITLE } from "@/components/page-header";
import { formatPercent } from "@/lib/format";
import { Mark } from "./mark";
import {
  fold,
  LEAD_MIN_AFTER,
  LEAD_MIN_BEFORE,
  percent,
  periodName,
  pickMovers,
  points,
  scaleTop,
} from "./model";
import styles from "./trends.module.css";

type Props = {
  comparison: Comparison | null;
  movers: readonly Mover[];
  lead: TrendsData["lead"];
  readOn: string | null;
  names: ReadonlyMap<string, string>;
  slots: ReadonlyMap<string, number>;
  full: boolean;
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
};

/**
 * The head of the page: what grew by the largest multiple, and under it, as the proof, what rose
 * and fell from the first complete period to the ads open today. The latest complete months are
 * the tick between.
 */
export function Compare({
  comparison,
  movers,
  lead,
  readOn,
  names,
  slots,
  full,
  onAdd,
  onRemove,
}: Props) {
  if (!comparison) {
    return (
      <header className="pt-8 pb-6 md:pt-12">
        <h1 className={PAGE_TITLE}>What Swedish IT job ads ask for</h1>
      </header>
    );
  }
  const { before, after } = comparison;
  const past = periodName(before);
  const between = periodName(after);
  const nameOf = (slug: string) => names.get(slug) ?? slug;
  const { rose, fell } = pickMovers(movers, lead?.slug ?? null);
  const top = scaleTop(
    Math.max(0, ...[...rose, ...fell].flatMap((m) => [m.before, m.middle, m.today])),
  );
  const at = (share: number) => `${(share / top) * 100}%`;
  // Kubernetes may lead by multiple while another skill gained more points: say which.
  const gained = lead && rose.find((m) => m.change > lead.change);

  const share = (m: Mover, period: Comparison["before"], value: number) => (
    <Metric
      id="trend.period.share"
      params={{ skill: m.slug, from: period.from, to: period.to }}
      value={value}
      format={percent}
    />
  );

  const row = (m: Mover) => {
    const up = m.change > 0;
    const isLead = m.slug === lead?.slug;
    const name = nameOf(m.slug);
    const slot = slots.get(m.slug);
    return (
      <li
        key={m.slug}
        data-mover={m.slug}
        data-lead={isLead || undefined}
        className={`${styles.row} ${isLead ? styles.leadRow : ""}`}
      >
        {/* One button for in and out, so that nothing moves and focus stays where it was. */}
        <span className={`${styles.name} flex flex-wrap items-center gap-x-3`}>
          <button
            type="button"
            disabled={slot === undefined && full}
            onClick={() => (slot === undefined ? onAdd(m.slug) : onRemove(m.slug))}
            aria-label={slot === undefined ? `Add ${name} to the chart` : undefined}
            className="group flex min-h-11 items-center gap-2 text-left font-semibold"
          >
            {slot === undefined ? (
              <span aria-hidden="true" className="w-2.5 text-ink-3 group-disabled:invisible">
                +
              </span>
            ) : (
              <Mark slot={slot} />
            )}
            <span>
              <span className="underline-offset-4 group-enabled:group-hover:underline">{name}</span>{" "}
              {slot !== undefined && (
                <span className="block text-xs font-normal whitespace-nowrap text-ink-2">
                  In chart · <span className="underline underline-offset-2">Undo</span>
                </span>
              )}
            </span>
          </button>
          {slot !== undefined && (
            <a
              href="#timeline"
              className="inline-flex min-h-11 items-center text-xs font-normal whitespace-nowrap underline underline-offset-2"
            >
              See in chart
            </a>
          )}
        </span>
        <span aria-hidden="true" className={styles.track}>
          <span
            className={up ? styles.rose : styles.fell}
            style={{ left: at(Math.min(m.before, m.today)), width: at(Math.abs(m.change)) }}
          />
          <span className={styles.middle} style={{ left: at(m.middle) }} />
          <span className={styles.start} style={{ left: at(m.before) }} />
          <span className={up ? styles.endUp : styles.endDown} style={{ left: at(m.today) }} />
        </span>
        <span className={styles.then}>
          <span className="sr-only">{past}: </span>
          {share(m, before, m.before)}
        </span>
        <span aria-hidden="true" className={styles.arrow}>
          →
        </span>
        <span className={styles.mid}>
          <span className="sr-only">{between}: </span>
          {share(m, after, m.middle)}
        </span>
        <span className={styles.now}>
          <span className="sr-only">Open today: </span>
          <Metric
            id="trend.live.share"
            params={{ skill: m.slug }}
            value={m.today}
            format={percent}
          />
        </span>
        <span className={styles.change}>
          <span className="sr-only">Change in points: </span>
          <Metric
            id="trend.live.change"
            params={{ skill: m.slug, from: before.from, to: before.to }}
            value={m.change}
            format={points}
          />
        </span>
      </li>
    );
  };

  return (
    <>
      <header data-testid="lead" className="pt-6 md:pt-12">
        {lead ? (
          <>
            <h1 className={PAGE_TITLE}>
              {nameOf(lead.slug)} grew{" "}
              <Metric
                id="trend.growth.top"
                params={{ from: before.from, to: before.to }}
                value={lead.multiple}
                format={fold}
              />{" "}
              in Swedish IT job ads
            </h1>
            <p className="mt-2 max-w-prose text-sm text-pretty text-ink-2 md:text-base">
              The largest multiple among skills in at least{" "}
              <span data-number-source="definition">{LEAD_MIN_BEFORE * 100}%</span> of ads in {past}{" "}
              and <span data-number-source="definition">{LEAD_MIN_AFTER * 100}%</span> of ads open
              today.
              {gained && (
                <>
                  {" "}
                  {nameOf(gained.slug)} gained more percentage points:{" "}
                  <Metric
                    id="trend.live.change"
                    params={{ skill: gained.slug, from: before.from, to: before.to }}
                    value={gained.change}
                    format={points}
                  />
                  .
                </>
              )}
            </p>
          </>
        ) : (
          <h1 className={PAGE_TITLE}>What Swedish IT job ads ask for</h1>
        )}
      </header>

      <section id="movers" aria-labelledby="movers-title" className="mt-4 md:mt-8">
        <h2 id="movers-title" className="text-base font-bold">
          What rose and what fell
        </h2>
        <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-ink-2">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className={styles.keyStart} /> {past}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className={styles.keyMiddle} /> {between}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className={styles.keyEnd} /> open today
          </span>
        </p>
        {/* The shared scale of the tracks, and on a wide screen the heads of the figures. */}
        <div aria-hidden="true" className={`${styles.row} ${styles.heads}`}>
          <span className={styles.track} data-number-source="axis scale">
            {Array.from({ length: Math.round(top * 10) + 1 }, (_, i) => i / 10).map((t) => (
              <span key={t} className={styles.tick} style={{ left: at(t) }}>
                {formatPercent(Math.round(t * 100))}
              </span>
            ))}
          </span>
          <span className={styles.then}>{past}</span>
          <span className={styles.mid}>{between}</span>
          <span className={styles.now}>Open today</span>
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
        <p className="mt-2 max-w-prose text-xs text-ink-3">
          {past}: ads published then. Today: ads open at the last read
          {readOn && `, ${formatDate(readOn)}`}. An employer&apos;s repeated copies count once in
          both. {between} are the latest months with complete ad texts.
        </p>
      </section>
    </>
  );
}
