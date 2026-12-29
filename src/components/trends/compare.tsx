"use client";

import { useEffect, useRef } from "react";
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
  shortPeriodName,
  scaleTop,
} from "./model";
import styles from "./trends.module.css";

/** The width of the arrowhead, as in the stylesheet. */
const HEAD = "0.625rem";

type Props = {
  comparison: Comparison | null;
  movers: readonly Mover[];
  lead: TrendsData["lead"];
  readOn: string | null;
  names: ReadonlyMap<string, string>;
  /** The visitor's own skills; empty for the example. */
  mine: ReadonlySet<string>;
  slots: ReadonlyMap<string, number>;
  full: boolean;
  onAdd: (slug: string) => void;
  onRemove: (slug: string) => void;
};

/**
 * The head of the page: what grew by the largest multiple, and under it, as the proof, what rose
 * and fell from the first complete period to the ads open today. The latest complete months are
 * a column of figures between, where there is room.
 */
export function Compare({
  comparison,
  movers,
  lead,
  readOn,
  names,
  mine,
  slots,
  full,
  onAdd,
  onRemove,
}: Props) {
  // Adding and removing swap a row's controls: focus goes to the one that took over, once it
  // is there.
  const swapped = useRef<{ slug: string; inChart: boolean } | null>(null);
  useEffect(() => {
    const want = swapped.current;
    if (!want || slots.has(want.slug) !== want.inChart) return;
    swapped.current = null;
    document
      .querySelector<HTMLElement>(`[data-mover="${want.slug}"] button`)
      ?.focus({ preventScroll: true });
  });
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
  const top = scaleTop(Math.max(0, ...[...rose, ...fell].flatMap((m) => [m.before, m.today])));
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
    const name = nameOf(m.slug);
    const slot = slots.get(m.slug);
    const own = mine.has(m.slug);
    // Under the name, inside the row's height: the list does not move when it is read.
    const title = (className: string) => (
      <span className="min-w-0 leading-tight">
        <span className={`block ${className}`}>{name}</span>
        {own && (
          <span className="block text-xs lg:text-sm leading-none font-normal text-ink-3">
            yours
          </span>
        )}
      </span>
    );
    return (
      <li key={m.slug} data-mover={m.slug} className={styles.row}>
        {slot === undefined ? (
          <button
            type="button"
            disabled={full}
            onClick={() => {
              swapped.current = { slug: m.slug, inChart: true };
              onAdd(m.slug);
            }}
            aria-label={own ? `Add ${name}, yours, to the chart` : `Add ${name} to the chart`}
            className={`${styles.name} group flex min-h-11 items-center gap-2 text-left font-semibold`}
          >
            <span aria-hidden="true" className="w-2.5 text-ink-3 group-disabled:invisible">
              +
            </span>
            {title("underline-offset-4 group-enabled:group-hover:underline")}
          </button>
        ) : (
          <span className={`${styles.name} flex min-h-11 items-center gap-2 font-semibold`}>
            <Mark slot={slot} />
            {title("")}
            <a
              href="#timeline"
              className="inline-flex min-h-11 shrink-0 items-center text-xs lg:text-sm font-normal whitespace-nowrap underline underline-offset-2 max-[359px]:hidden"
            >
              In chart
            </a>
            <button
              type="button"
              onClick={() => {
                swapped.current = { slug: m.slug, inChart: false };
                onRemove(m.slug);
              }}
              aria-label={`Remove ${name} from the chart`}
              className={styles.remove}
            >
              <span aria-hidden="true">×</span>
            </button>
          </span>
        )}
        <span aria-hidden="true" className={styles.track}>
          {/* The bar stops at the arrowhead's base, so that only its tip marks the value. */}
          <span
            className={up ? styles.rose : styles.fell}
            style={{
              left: up ? at(m.before) : `calc(${at(m.today)} + ${HEAD})`,
              width: `max(0px, calc(${at(Math.abs(m.change))} - ${HEAD}))`,
            }}
          />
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
              It is in{" "}
              <Metric
                id="trend.live.share"
                params={{ skill: lead.slug }}
                value={lead.today}
                format={percent}
              />{" "}
              of open ads today, up from{" "}
              <Metric
                id="trend.period.share"
                params={{ skill: lead.slug, from: before.from, to: before.to }}
                value={lead.before}
                format={percent}
              />{" "}
              in {past}.<sup aria-hidden="true">*</sup>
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
        {lead && (
          <p data-lead className="mt-2 border-y border-edge py-2 text-sm">
            <span className="font-bold">Fastest growing:</span> {nameOf(lead.slug)},{" "}
            <Metric
              id="trend.growth.top"
              params={{ from: before.from, to: before.to }}
              value={lead.multiple}
              format={fold}
            />{" "}
            its {past} share
          </p>
        )}
        <p className="mt-1 flex flex-wrap gap-x-4 text-xs lg:text-sm text-ink-2">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className={styles.keyStart} /> {past}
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
          <span className={styles.mid}>{shortPeriodName(after)}</span>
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
        <div className="mt-2 max-w-prose text-xs lg:text-sm text-ink-3">
          {lead && (
            <p data-testid="lead-rule">
              * The largest multiple among skills in at least{" "}
              <span data-number-source="definition">{LEAD_MIN_BEFORE * 100}%</span> of ads then and{" "}
              <span data-number-source="definition">{LEAD_MIN_AFTER * 100}%</span> now.
              {gained && (
                <>
                  {" "}
                  {nameOf(gained.slug)} gained more points:{" "}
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
          )}
          <p>
            Today: ads open{readOn ? ` ${formatDate(readOn)}` : " at the last read"}. An
            employer&apos;s repeated copies count once.
          </p>
        </div>
      </section>
    </>
  );
}
