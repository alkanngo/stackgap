"use client";

import { Fragment, useState } from "react";
import { Metric } from "@/components/metric";
import { isUnfinished } from "@/hn/quarters";
import { formatPercent } from "@/lib/format";
import { quarterName, shareOf, type HnSeries, type Quarter } from "./hn-model";
import { Mark } from "./mark";
import { axis, percent, spread } from "./model";
import styles from "./trends.module.css";

export type HnLine = { series: HnSeries; slot: number };

/** The height of a name's label, as a share of the plot's. */
const labelHeight = (name: string) => (name.length > 11 && name.includes(" ") ? 0.135 : 0.086);
/** The height of a mark on the plot, in percent of it, a little to spare. */
const MARK = 4.2;

/**
 * Every quarter at its own place, a line per skill, and under them how many posts each quarter
 * has. A quarter not yet over is reached by a dashed stretch. As the Swedish chart, the lines are
 * SVG stretched to the box and every word is HTML, so the server's HTML is complete.
 */
export function HnChart({
  quarters,
  lines,
  readOn,
  cursor,
  onCursor,
  still,
}: {
  quarters: readonly Quarter[];
  lines: readonly HnLine[];
  readOn: string;
  cursor: number;
  onCursor: (index: number) => void;
  still: ReadonlySet<string>;
}) {
  const [focused, setFocused] = useState(false);
  const [pointed, setPointed] = useState(false);
  const n = quarters.length;
  const last = n - 1;
  const open = isUnfinished(quarters[last]!.quarter, readOn);
  const values = lines.map(({ series }) => quarters.map((_, i) => shareOf(series, quarters, i)));
  const scale = axis(Math.max(0, ...values.flat().map((v) => v ?? 0)));
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (share: number) => (1 - share / scale.max) * 100;
  const top = (share: number) => `${y(share)}%`;
  const most = Math.max(1, ...quarters.map((q) => q.ads));

  const ends = lines.map((_, k) => values[k]![last] ?? 0);
  const labelY = spread(
    ends.map((v) => y(v) / 100),
    lines.map((l) => labelHeight(l.series.name)),
    0,
    1,
  );
  // Marks that would cover each other stand side by side.
  const column: number[] = [];
  const lowest: number[] = [];
  for (const k of lines.map((_, k) => k).sort((a, b) => y(ends[a]!) - y(ends[b]!))) {
    const free = lowest.findIndex((at) => y(ends[k]!) - at >= MARK);
    column[k] = free < 0 ? lowest.length : free;
    lowest[column[k]!] = y(ends[k]!);
  }
  const stacked = Math.max(0, lowest.length - 1) * 0.6875;

  const quarter = quarters[cursor]!;
  const said = lines
    .map(({ series }, k) => `${series.name} ${percent(values[k]![cursor] ?? 0)}`)
    .join(", ");
  const unfinished = isUnfinished(quarter.quarter, readOn) ? ", not over yet" : "";
  const move = (clientX: number, slider: HTMLElement) => {
    const box = slider.getBoundingClientRect();
    onCursor(Math.min(last, Math.max(0, Math.floor(((clientX - box.left) / box.width) * n))));
  };
  const marked = focused || pointed;
  const years = quarters.flatMap((q, i) => (q.quarter.endsWith("Q1") ? [i] : []));

  return (
    <div className="@container">
      <div
        data-chart
        className={styles.chart}
        style={{ "--after": "0px", "--stack": `${stacked}rem` } as React.CSSProperties}
      >
        <div
          aria-hidden="true"
          data-number-source="axis scale"
          className="absolute inset-x-0"
          style={{ top: "var(--top)", bottom: "var(--bottom)" }}
        >
          {scale.ticks.map((t) => (
            <div key={t} className="absolute inset-x-0" style={{ top: top(t) }}>
              <span
                className="absolute left-0 -translate-y-1/2 text-ink-3"
                style={{ width: "calc(var(--y) - 0.375rem)", textAlign: "right" }}
              >
                {formatPercent(Math.round(t * 100))}
              </span>
              <span
                data-gridline
                className={`absolute right-0 h-px ${t === 0 ? "bg-edge" : "bg-hairline"}`}
                style={{ left: "var(--y)" }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden="true" data-frame className={styles.frame} />

        <div aria-hidden="true" className={styles.plot}>
          {lines.map(({ series, slot }, k) => {
            const path = (from: number, to: number) =>
              values[k]!.slice(from, to + 1)
                .map((v, i) => `${i ? "L" : "M"}${x(from + i)} ${y(v ?? 0)}`)
                .join("");
            return (
              // One layer per line, so that a new one can be revealed without touching the rest.
              <div
                key={series.slug}
                data-line={series.slug}
                className={`absolute inset-0 ${still.has(series.slug) ? "" : styles.draw}`}
              >
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.wide}>
                  <path
                    className={styles.line}
                    data-part="finished"
                    stroke={`var(--s${slot})`}
                    d={path(0, open ? last - 1 : last)}
                  />
                  {open && last > 0 && (
                    <path
                      className={styles.bridge}
                      data-part="unfinished"
                      stroke={`var(--s${slot})`}
                      d={path(last - 1, last)}
                    />
                  )}
                </svg>
              </div>
            );
          })}
          {marked && (
            <>
              <div
                data-cursor
                className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink"
                style={{ left: `${x(cursor)}%` }}
              />
              {lines.map(({ series, slot }, k) => (
                <span
                  key={series.slug}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface p-0.5"
                  style={{ left: `${x(cursor)}%`, top: top(values[k]![cursor] ?? 0) }}
                >
                  <Mark slot={slot} />
                </span>
              ))}
            </>
          )}
        </div>

        {/* The latest quarter's shares at their true height, led to the names. */}
        <div
          aria-hidden="true"
          data-latest
          className={`${styles.gutter} [--end:1.875rem] @max-[23rem]:[--end:calc(var(--tight)-0.125rem)]`}
          style={{ "--tight": `${1.25 + stacked}rem` } as React.CSSProperties}
        >
          {lines.map(({ series, slot }, k) => {
            const left = `${0.375 + column[k]! * 0.6875}rem`;
            return (
              <Fragment key={series.slug}>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className={styles.leaders}
                  style={{ left, width: `calc(var(--end) - ${left})` }}
                >
                  <line
                    x1={0}
                    y1={y(ends[k]!)}
                    x2={100}
                    y2={labelY[k]! * 100}
                    stroke={`var(--s${slot})`}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span
                  className="absolute flex -translate-x-1/2 -translate-y-1/2"
                  style={{ top: top(ends[k]!), left }}
                >
                  <Mark slot={slot} size={11} />
                </span>
                <span
                  data-end-label={series.slug}
                  className="absolute right-0 left-8 flex -translate-y-1/2 items-baseline gap-1 leading-tight @max-[23rem]:left-(--tight) @max-[23rem]:flex-col @max-[23rem]:items-start @max-[23rem]:gap-0 @max-[23rem]:leading-none"
                  style={{ top: `${labelY[k]! * 100}%` }}
                >
                  <span className="narrow shrink-0 font-bold">
                    <Metric
                      id="trend.hn.quarter.share"
                      params={{ skill: series.slug, quarter: quarters[last]!.quarter }}
                      value={ends[k]!}
                      format={percent}
                    />
                  </span>
                  <span className="narrow max-w-full min-w-0 break-words">{series.name}</span>
                </span>
              </Fragment>
            );
          })}
        </div>
        <span
          aria-hidden="true"
          data-latest-quarter
          data-number-source="quarter name"
          className="absolute pt-1.5 pl-1 leading-tight font-semibold whitespace-nowrap"
          style={{ left: "calc(100% - var(--labels))", top: "calc(100% - var(--bottom))" }}
        >
          {quarterName(quarters[last]!.quarter)}
        </span>

        <div
          aria-hidden="true"
          data-number-source="quarter name"
          className={`${styles.plot} @container`}
          style={{ top: "auto", bottom: 0, height: "var(--bottom)" }}
        >
          {years.map((index, k) => {
            const left = `${(index / n) * 100}%`;
            // Every year where there is room, else every second or fourth one.
            // A year that starts just left of the latest quarter's name needs a wide chart.
            const room =
              n - index <= 4
                ? "hidden @min-[30rem]:block"
                : k % 4 === 0
                  ? ""
                  : k % 2
                    ? "hidden @min-[24rem]:block"
                    : "hidden @min-[14rem]:block";
            return (
              <Fragment key={index}>
                <span className="absolute top-0 h-1 w-px bg-edge" style={{ left }} />
                <span
                  data-tick={quarters[index]!.quarter}
                  className={`absolute top-1.5 text-ink-3 ${room}`}
                  style={{ left }}
                >
                  {quarters[index]!.quarter.slice(0, 4)}
                </span>
              </Fragment>
            );
          })}
        </div>

        <div className={styles.plot}>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Quarter shown in the readout"
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={cursor}
            aria-valuetext={`${quarterName(quarter.quarter)}${unfinished}, ${quarter.ads} posts. ${said}`}
            className={styles.slider}
            onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
            onBlur={() => setFocused(false)}
            onPointerDown={(e) => {
              setPointed(true);
              move(e.clientX, e.currentTarget);
            }}
            onPointerMove={(e) => {
              // A mouse reads by hovering; a finger or pen while it is down.
              if (e.pointerType === "mouse" || e.buttons > 0) {
                setPointed(true);
                move(e.clientX, e.currentTarget);
              }
            }}
            onKeyDown={(e) => {
              const moves: Record<string, number> = {
                ArrowLeft: -1,
                ArrowDown: -1,
                ArrowRight: 1,
                ArrowUp: 1,
                PageDown: -4,
                PageUp: 4,
                Home: -n,
                End: n,
              };
              const by = moves[e.key];
              if (by === undefined) return;
              e.preventDefault();
              setFocused(true);
              onCursor(Math.min(last, Math.max(0, cursor + by)));
            }}
          />
        </div>
      </div>

      {/* How many posts each quarter's shares are of. */}
      <div aria-hidden="true" data-posts className={styles.posts}>
        <span className={styles.postsMost} data-number-source="axis scale">
          {most.toLocaleString("en-US")}
        </span>
        <div className={styles.postsBars}>
          {quarters.map((q, i) => (
            <span
              key={q.quarter}
              data-bar={q.quarter}
              className={i === cursor && marked ? styles.barOn : styles.bar}
              data-unfinished={isUnfinished(q.quarter, readOn) || undefined}
              style={{ height: `${(q.ads / most) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <p className="pt-1 text-xs text-ink-2 lg:text-sm">
        Bars: posts in each quarter.
        {open && (
          <span data-testid="unfinished" data-number-source="quarter name">
            {" "}
            Dashed: {quarterName(quarters[last]!.quarter)} is not over yet.
          </span>
        )}
      </p>
    </div>
  );
}
