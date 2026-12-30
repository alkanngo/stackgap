"use client";

import { Fragment, useState } from "react";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { Mark } from "./mark";
import {
  axis,
  monthName,
  percent,
  shortPeriodName,
  segments,
  shareAt,
  spans,
  spread,
  yearlyFloors,
  type Month,
  type Series,
} from "./model";
import { columns, monthInColumns, monthsBetween, timeScale } from "./scale";
import styles from "./trends.module.css";

export type Line = { series: Series; slot: number; live: number };

/**
 * The height of a label of today's share, as a share of the plot's: figure and name, and more
 * for a name that takes a second line.
 */
const labelHeight = (name: string) => (name.length > 11 && name.includes(" ") ? 0.135 : 0.086);
/** The height of a mark on the plot, in percent of it, a little to spare. */
const MARK = 4.2;

/**
 * One run of incomplete months as a single step line: level through each year, upright between
 * years. It starts and ends on its own months, so it never touches a complete line.
 */
function steps(
  floors: ReturnType<typeof yearlyFloors>,
  x: (index: number) => number,
  y: (share: number) => number,
): string {
  return floors
    .map((f, i) => {
      const start = i ? `V${y(f.share)}` : `M${x(f.first)} ${y(f.share)}`;
      return `${start}H${x(i === floors.length - 1 ? f.last : f.last + 0.5)}`;
    })
    .join("");
}

/** Runs that touch, as one. */
function joined(all: { from: number; to: number }[], run: { from: number; to: number }) {
  const last = all[all.length - 1];
  if (last && last.to === run.from - 1) last.to = run.to;
  else all.push({ from: run.from, to: run.to });
  return all;
}

/**
 * Lines are SVG stretched to the box; everything with a shape or a word is HTML placed in
 * percentages. So the chart is complete in the server's HTML and needs no measuring.
 */
export function TrendChart({
  months,
  range: [from, to],
  lines,
  cursor,
  onCursor,
  still,
  picked,
  minimums,
  readOn,
  complete,
  shown,
}: {
  months: readonly Month[];
  range: [number, number];
  lines: readonly Line[];
  cursor: number;
  onCursor: (index: number) => void;
  /** Lines already there; the others are drawn in. */
  still: ReadonlySet<string>;
  /** Whether the incomplete months are drawn, as minimums. */
  minimums: boolean;
  /** Whether the visitor chose the month; until then no month is marked on the plot. */
  picked: boolean;
  /** The day the open ads were last read, which is today on the time axis. */
  readOn: string | null;
  /** Only the complete periods, each in a column; else every month on one axis. */
  complete: boolean;
  /** The months that have a place on the chart, which the keys step through. */
  shown: readonly number[];
}) {
  const [focused, setFocused] = useState(false);
  const marked = picked || focused;
  const n = to - from + 1;
  const all = lines.flatMap(({ series, live }) => [
    live,
    ...shown.map((i) => shareAt(series, months, i) ?? 0),
  ]);
  const scale = axis(Math.max(0, ...all));
  const runs = spans(months, from, to);
  const lost = runs.filter((s) => s.status === "partial");
  // To the end of the history, the axis runs on to today.
  const current = to === months.length - 1;
  const after =
    current && readOn ? Math.max(0, monthsBetween(months[to]!.month, readOn.slice(0, 7))) : 0;
  const { at, monthAt } = timeScale(from, to, after);
  /** What the lines are drawn in: a column each, or the one axis. */
  const cols = complete
    ? columns(runs.filter((s) => s.status !== "partial").reduce(joined, []))
    : [{ from, to, left: "0%", width: at(n) }];
  const colOf = (index: number) => cols.find((c) => index >= c.from && index <= c.to);
  /** The place `part` of the way across a month, as a CSS length from the plot's left. */
  const place = (index: number, part: number) => {
    const c = colOf(index)!;
    return `calc(${c.left} + ${c.width} * ${(index - c.from + part) / (c.to - c.from + 1)})`;
  };
  const middle = (index: number) => place(index, 0.5);
  const y = (share: number) => (1 - share / scale.max) * 100;
  const top = (share: number) => `${y(share)}%`;

  const drawn = lines.map((line) => ({
    ...line,
    segments: segments(line.series, months, from, to),
  }));
  const labelY = spread(
    lines.map((l) => y(l.live) / 100),
    lines.map((l) => labelHeight(l.series.name)),
    0,
    1,
  );
  // Each mark stands at its true height; marks that would cover each other stand side by side.
  const column = new Map<string, number>();
  const lowest: number[] = [];
  for (const line of [...lines].sort((a, b) => y(a.live) - y(b.live))) {
    const free = lowest.findIndex((last) => y(line.live) - last >= MARK);
    const col = free < 0 ? lowest.length : free;
    lowest[col] = y(line.live);
    column.set(line.series.slug, col);
  }
  /** On a phone the names start just past the marks, to have the width. */
  const stacked = Math.max(0, lowest.length - 1) * 0.6875;
  const tight = `${1.25 + stacked}rem`;
  /**
   * Where a short column's lines end, a mark for each: two that end together stand side by
   * side, so that both are seen.
   */
  const ends = complete
    ? cols
        .filter((c) => c !== cols.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)))
        .flatMap((c) => {
          const taken: number[] = [];
          return lines
            .flatMap(({ series, slot }) => {
              const share = shareAt(series, months, c.to);
              return share === null ? [] : [{ slug: series.slug, slot, share }];
            })
            .sort((a, b) => b.share - a.share)
            .map((end) => {
              const free = taken.findIndex((last) => y(end.share) - last >= MARK);
              const beside = free < 0 ? taken.length : free;
              taken[beside] = y(end.share);
              return { ...end, index: c.to, beside };
            });
        })
    : [];
  /** A lost period, in words. */
  const span = (s: { from: number; to: number }, dash: string) =>
    s.to > s.from
      ? `${monthName(months[s.from]!.month)}${dash}${monthName(months[s.to]!.month)}`
      : monthName(months[s.from]!.month);
  const move = (clientX: number, slider: HTMLElement) => {
    const box = slider.getBoundingClientRect();
    if (!complete) return onCursor(monthAt(clientX - box.left, box.width));
    const drawn = slider.closest(`.${styles.chart}`)!.querySelectorAll("[data-column]");
    onCursor(
      monthInColumns(
        clientX,
        cols.map((c, i) => {
          const { left, right } = drawn[i]!.getBoundingClientRect();
          return { from: c.from, to: c.to, left, right };
        }),
      ),
    );
  };
  const position = Math.max(0, shown.indexOf(cursor));
  const step = (by: number) =>
    onCursor(shown[Math.min(shown.length - 1, Math.max(0, position + by))]!);

  const month = months[cursor]!;
  const values = lines
    .map(({ series }) => {
      const share = shareAt(series, months, cursor);
      return `${series.name} ${share === null ? "no data" : percent(share)}`;
    })
    .join(", ");
  const quality =
    month.status === "ok"
      ? "complete texts"
      : month.status === "partial"
        ? "the archive lost ad text, shares are minimums"
        : "no data";

  /** The labels of the time axis: Januaries, or a few months of a period under three years. */
  const labelled = complete
    ? cols.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a))
    : cols[0]!;
  const long = labelled.to - labelled.from + 1;
  const years = Array.from({ length: long }, (_, i) => labelled.from + i).filter((i) =>
    long > 30 ? months[i]!.month.endsWith("-01") : (i - labelled.from) % Math.ceil(long / 4) === 0,
  );

  return (
    <div className="@container">
      <div
        className={styles.chart}
        data-minimums={minimums || undefined}
        data-complete={complete || undefined}
        style={
          {
            "--after": complete || current ? "0px" : "1.5rem",
            "--stack": `${stacked}rem`,
          } as React.CSSProperties
        }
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
        {/* One frame and one scale, through to today. */}
        <div aria-hidden="true" data-frame className={styles.frame} />

        {/* The periods the archive damaged, at their true width, saying so inside. A gap is
          shaded without a word: the list below gives its reason. */}
        <div aria-hidden="true" className={styles.plot}>
          {runs.map((s) =>
            complete || s.status === "ok" ? null : (
              <div
                key={s.from}
                data-band={s.status}
                className={`@container absolute inset-y-0 flex justify-center ${
                  minimums ? "items-end" : "items-center"
                }`}
                style={{
                  left: at(s.from - from),
                  width: at(s.to - s.from + 1),
                  background: "var(--band)",
                }}
              >
                {/* Over the plot when minimums are drawn in the band, else in its middle. As
                  many words as the width takes in any font. */}
                {s.status === "partial" && (
                  <span
                    data-band-label
                    className={`narrow hidden text-center leading-tight whitespace-nowrap text-ink-2 @min-[2.6em]:block ${
                      minimums ? "absolute bottom-full pb-1" : ""
                    }`}
                  >
                    <span className="block @min-[4.5em]:hidden">
                      Lost
                      <br />
                      text
                      <br />
                      {months[s.from]!.month.slice(0, 4)}
                      {months[s.to]!.month.slice(0, 4) !== months[s.from]!.month.slice(0, 4) && (
                        <>
                          <br />–{months[s.to]!.month.slice(2, 4)}
                        </>
                      )}
                    </span>
                    <span className="hidden @min-[4.5em]:block @min-[10em]:hidden">
                      Lost text
                      <br />
                      {monthName(months[s.from]!.month)}
                      {s.to > s.from && (
                        <>
                          <br />
                          to
                          <br />
                          {monthName(months[s.to]!.month)}
                        </>
                      )}
                    </span>
                    <span className="hidden @min-[10em]:block">
                      Lost ad text
                      <br />
                      {span(s, "–")}
                    </span>
                  </span>
                )}
              </div>
            ),
          )}
        </div>

        <div aria-hidden="true" className={styles.plot}>
          {cols.map((c) => (
            <div
              key={c.from}
              data-column={months[c.from]!.month}
              className="absolute inset-y-0"
              style={{ left: c.left, width: c.width }}
            />
          ))}
          {drawn.map(({ series, slot, segments: parts }) => (
            // One layer per line, so that a new one can be revealed without touching the rest.
            <div
              key={series.slug}
              className={`absolute inset-0 ${still.has(series.slug) ? "" : styles.draw}`}
              data-line={series.slug}
            >
              {/* One drawing per column: no line can reach from one into another. */}
              {cols.map((c) => {
                const length = c.to - c.from + 1;
                const x = (index: number) => ((index - c.from + 0.5) / length) * 100;
                return (
                  <svg
                    key={c.from}
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className={styles.svg}
                    style={{ left: c.left, width: c.width }}
                  >
                    {parts
                      .filter((part) => minimums || part.status === "ok")
                      .filter((part) => colOf(part.points[0]!.index) === c)
                      .map((part) => (
                        <path
                          key={part.points[0]!.index}
                          className={part.status === "ok" ? styles.line : styles.floor}
                          data-status={part.status}
                          stroke={`var(--s${slot})`}
                          d={
                            part.status === "partial"
                              ? steps(yearlyFloors(part.points, months), x, y)
                              : part.points
                                  .map((p, i) => `${i ? "L" : "M"}${x(p.index)} ${y(p.share)}`)
                                  .join("")
                                  // A single month has no length: a zero-length stroke is a dot.
                                  .concat(part.points.length === 1 ? "h0.01" : "")
                          }
                        />
                      ))}
                  </svg>
                );
              })}
            </div>
          ))}
          {ends.map((end) => (
            <span
              key={`${end.slug} ${end.index}`}
              data-end-mark={end.slug}
              className="absolute flex -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `calc(${middle(end.index)} - ${end.beside * 0.625}rem)`,
                top: top(end.share),
              }}
            >
              <Mark slot={end.slot} size={9} />
            </span>
          ))}
          {marked && colOf(cursor) && (
            <>
              <div
                data-cursor
                className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink"
                style={{ left: middle(cursor) }}
              />
              {/* A lost month has a mark only where its minimum is drawn. */}
              {(minimums || month.status === "ok") &&
                lines.map(({ series, slot }) => {
                  const share = shareAt(series, months, cursor);
                  return share === null ? null : (
                    <span
                      key={series.slug}
                      className="absolute flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface p-0.5"
                      style={{ left: middle(cursor), top: top(share) }}
                    >
                      <Mark slot={slot} />
                    </span>
                  );
                })}
            </>
          )}
        </div>

        {/* Today, where it is in time when the history runs to its end, else ruled off: each
          skill's share of the ads open now, at its true height, led to its name. */}
        <div
          aria-hidden="true"
          data-live
          className={`${styles.gutter} ${current ? "" : styles.apart} [--end:1.875rem] @max-[23rem]:[--end:calc(var(--tight)-0.125rem)]`}
          style={{ "--tight": tight } as React.CSSProperties}
        >
          {lines.map(({ series, slot, live }, i) => {
            const left = `${0.375 + column.get(series.slug)! * 0.6875}rem`;
            return (
              <svg
                key={series.slug}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className={styles.leaders}
                style={{ left, width: `calc(var(--end) - ${left})` }}
              >
                <line
                  x1={0}
                  y1={y(live)}
                  x2={100}
                  y2={labelY[i]! * 100}
                  stroke={`var(--s${slot})`}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            );
          })}
          {lines.map(({ series, slot, live }, i) => (
            <Fragment key={series.slug}>
              <span
                data-point={series.slug}
                className="absolute flex -translate-x-1/2 -translate-y-1/2"
                style={{ top: top(live), left: `${0.375 + column.get(series.slug)! * 0.6875}rem` }}
              >
                <Mark slot={slot} size={11} />
              </span>
              <span
                data-end-label={series.slug}
                className="absolute right-0 left-8 flex -translate-y-1/2 items-baseline gap-1 leading-tight @max-[23rem]:left-(--tight) @max-[23rem]:flex-col @max-[23rem]:items-start @max-[23rem]:gap-0 @max-[23rem]:leading-none"
                style={{ top: `${labelY[i]! * 100}%` }}
              >
                <span className="narrow shrink-0 font-bold">
                  <Metric
                    id="trend.live.share"
                    params={{ skill: series.slug }}
                    value={live}
                    format={percent}
                  />
                </span>
                <span className="narrow max-w-full min-w-0 break-words">{series.name}</span>
              </span>
            </Fragment>
          ))}
        </div>
        {/* The columns are apart, and the axis is broken between them: their distance is no time. */}
        {complete && (
          <div aria-hidden="true" className={styles.plot}>
            {cols.map((c) => (
              <span
                key={c.from}
                data-axis-break
                className={styles.break}
                style={{ left: `calc(${c.left} + ${c.width} + var(--gap) / 2)` }}
              />
            ))}
            {cols.map((c) => {
              if (c === labelled) return null;
              const title = shortPeriodName({
                from: months[c.from]!.month,
                to: months[c.to]!.month,
              });
              return (
                <span
                  key={c.from}
                  data-panel-title
                  className="absolute bottom-full flex flex-col items-center pb-1.5 leading-tight font-semibold whitespace-nowrap md:flex-row md:gap-[0.25em]"
                  // Over its column, but never past the space after it, where today's head begins.
                  style={{
                    left: `calc(${c.left} + ${c.width} / 2)`,
                    translate: "min(-50%, calc(var(--short) / 2 + var(--gap) - 100%))",
                  }}
                >
                  <span>{title.slice(0, -5)}</span> <span>{title.slice(-4)}</span>
                </span>
              );
            })}
          </div>
        )}
        <span
          aria-hidden="true"
          data-today
          className="absolute pb-1.5 pl-1 leading-tight font-semibold"
          style={{ left: "calc(100% - var(--labels))", bottom: "calc(100% - var(--top))" }}
        >
          Today
        </span>

        <div
          aria-hidden="true"
          className={`${styles.plot} @container`}
          style={{ top: "auto", bottom: 0, height: "var(--bottom)" }}
        >
          {/* A short column names its first and last month. */}
          {complete &&
            cols
              .filter((c) => c !== labelled)
              .map((c) => (
                <span
                  key={c.from}
                  data-end-ticks
                  className="absolute top-1.5 -mx-1.5 flex justify-between whitespace-nowrap text-ink-3"
                  style={{ left: c.left, width: `calc(${c.width} + 0.75rem)` }}
                >
                  <span>{monthName(months[c.from]!.month).slice(0, 3)}</span>
                  <span>{monthName(months[c.to]!.month).slice(0, 3)}</span>
                </span>
              ))}
          {years.map((index, k) => {
            const month = months[index]!.month;
            // Every year where the plot has room for them, else every second or fourth one.
            const room =
              long <= 60 || k % 4 === 0
                ? ""
                : k % 2
                  ? "hidden @min-[19rem]:block"
                  : "hidden @min-[12rem]:block";
            const left = place(index, 0);
            return (
              <Fragment key={index}>
                <span className="absolute top-0 h-1 w-px bg-edge" style={{ left }} />
                <span
                  data-tick={month}
                  className={`absolute top-1.5 whitespace-nowrap text-ink-3 ${room}`}
                  style={{ left }}
                >
                  {long > 30 ? month.slice(0, 4) : monthName(month)}
                </span>
              </Fragment>
            );
          })}
        </div>

        <div className={styles.plot}>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Month shown in the readout"
            aria-valuemin={0}
            aria-valuemax={shown.length - 1}
            aria-valuenow={position}
            aria-valuetext={`${monthName(month.month)}, ${quality}. ${values}`}
            className={styles.slider}
            onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
            onBlur={() => setFocused(false)}
            onPointerDown={(e) => move(e.clientX, e.currentTarget)}
            onPointerMove={(e) => {
              // A mouse reads by hovering; a finger or pen while it is down.
              if (e.pointerType === "mouse" || e.buttons > 0) {
                move(e.clientX, e.currentTarget);
              }
            }}
            onKeyDown={(e) => {
              const moves: Record<string, number> = {
                ArrowLeft: -1,
                ArrowDown: -1,
                ArrowRight: 1,
                ArrowUp: 1,
                PageDown: -12,
                PageUp: 12,
                Home: -shown.length,
                End: shown.length,
              };
              const by = moves[e.key];
              if (by === undefined) return;
              e.preventDefault();
              setFocused(true);
              step(by);
            }}
          />
        </div>
      </div>
      {/* For who cannot see the bands. */}
      {!complete && lost.length > 0 && (
        <p data-testid="not-shown" className="sr-only">
          Lost ad text: {lost.map((s) => span(s, " to ")).join(" and ")}.
        </p>
      )}
    </div>
  );
}
