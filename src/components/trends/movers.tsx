"use client";

import type { Comparison, Mover } from "@/app/trends/data";
import { Mark } from "./mark";
import { Metric } from "@/components/metric";
import { monthName, percent, points } from "./model";
import styles from "./trends.module.css";

const SHOWN = 6;
export function pickMovers(movers: readonly Mover[]) {
  const byChange = [...movers].sort((a, b) => b.change - a.change || a.slug.localeCompare(b.slug));
  return {
    rose: byChange.filter((m) => m.change > 0).slice(0, SHOWN),
    fell: byChange
      .filter((m) => m.change < 0)
      .reverse()
      .slice(0, SHOWN),
  };
}

const span = (p: Comparison["before"]) => `${monthName(p.from)} to ${monthName(p.to)}`;

/**
 * Change between the two complete periods, drawn from the rule: what rose reaches over it,
 * what fell stays short of it.
 */
export function Movers({
  comparison,
  movers,
  names,
  slots,
  full,
  onAdd,
}: {
  comparison: Comparison;
  movers: readonly Mover[];
  names: ReadonlyMap<string, string>;
  slots: ReadonlyMap<string, number>;
  full: boolean;
  onAdd: (slug: string) => void;
}) {
  const { rose, fell } = pickMovers(movers);
  const max = Math.max(1e-9, ...[...rose, ...fell].map((m) => Math.abs(m.change)));
  const { before, after } = comparison;
  const changeParams = (skill: string) => ({
    skill,
    from: before.from,
    to: before.to,
    sinceFrom: after.from,
    sinceTo: after.to,
  });

  const row = (m: Mover) => {
    const up = m.change > 0;
    // The longest bar is what fits right of the rule beside its figure.
    const width = `calc(var(--reach) * ${Math.abs(m.change) / max})`;
    const name = names.get(m.slug) ?? m.slug;
    const slot = slots.get(m.slug);
    return (
      <li
        key={m.slug}
        data-mover={m.slug}
        className="relative flex min-h-14 items-center border-b border-hairline py-1"
      >
        <div className="flex w-full max-w-[48%] flex-col md:max-w-none md:flex-row md:items-center">
          <button
            type="button"
            disabled={slot !== undefined || full}
            onClick={() => onAdd(m.slug)}
            aria-label={slot === undefined ? `Add ${name} to the chart` : `${name} is on the chart`}
            className="group flex min-h-11 items-center gap-2 text-left font-semibold md:w-[36%]"
          >
            {slot === undefined ? (
              <span aria-hidden="true" className="w-2.5 text-ink-3 group-disabled:invisible">
                +
              </span>
            ) : (
              <Mark slot={slot} />
            )}
            <span className="underline-offset-4 group-enabled:group-hover:underline">{name}</span>
          </button>
          <span className="pl-4.5 text-xs text-ink-2 md:pl-0 md:text-sm">
            <Metric
              id="trend.period.share"
              params={{ skill: m.slug, from: before.from, to: before.to }}
              value={m.before}
              format={percent}
            />
            {" → "}
            <Metric
              id="trend.period.share"
              params={{ skill: m.slug, from: after.from, to: after.to }}
              value={m.after}
              format={percent}
            />
          </span>
        </div>
        <span
          aria-hidden="true"
          className="absolute top-1/2 h-3 -translate-y-1/2"
          style={
            up
              ? { left: "70%", width, background: "var(--ink)" }
              : { right: "30%", width, boxShadow: "inset 0 0 0 1.5px var(--ink)" }
          }
        />
        <span
          className="absolute top-1/2 -translate-y-1/2 px-1.5 text-sm font-bold whitespace-nowrap"
          style={up ? { left: `calc(70% + ${width})` } : { right: `calc(30% + ${width})` }}
        >
          <Metric
            id="trend.period.change"
            params={changeParams(m.slug)}
            value={m.change}
            format={points}
          />
        </span>
      </li>
    );
  };

  return (
    <section
      id="movers"
      aria-labelledby="movers-title"
      className="mt-14 [--reach:19%] md:[--reach:24%]"
    >
      <div>
        <div>
          <h2 id="movers-title" className="wide text-xl font-bold">
            What rose and what fell
          </h2>
          <p className="mt-2 max-w-prose text-ink-2">
            Only complete months are compared: {span(before)} against {span(after)}. Each share is
            all ads naming the skill in the period, divided by all ads in it. The change is in
            percentage points.
          </p>
          <p className="mt-2 max-w-prose text-sm text-ink-3">
            The later period is only{" "}
            <Metric
              id="trend.period.months"
              params={{ from: after.from, to: after.to }}
              value={after.months}
            />{" "}
            months from a busy hiring year, so read it as a direction.
          </p>
        </div>
      </div>
      {(
        [
          ["Rose", rose],
          ["Fell", fell],
        ] as const
      ).map(([title, list]) => (
        <div key={title}>
          <div className="mt-6 flex items-end border-b border-ink pb-1">
            <h3 className="font-bold md:w-[36%]">{title}</h3>
            <p className="hidden text-xs text-ink-2 md:block">
              {span(before)} → {span(after)}
            </p>
          </div>
          {/* The one rule on this page: no change. What rose is over it. */}
          <ul className={styles.zero}>{list.map(row)}</ul>
        </div>
      ))}
    </section>
  );
}
