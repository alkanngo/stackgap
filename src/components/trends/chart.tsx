"use client";

import { Fragment, useState } from "react";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { Mark } from "./mark";
import {
  axis,
  monthName,
  percent,
  segments,
  shareAt,
  shortPeriodName,
  spans,
  spread,
  yearlyFloors,
  type Month,
  type Series,
} from "./model";
import { monthAt, monthsBetween, timeScale } from "./scale";
import styles from "./trends.module.css";

export type Line = { series: Series; slot: number; live: number };

/**
 * The height of a label of today's share, as a share of the plot's: figure and name, and more
 * for a name that takes a second line, or a word so long that a narrow phone breaks it.
 */
const labelHeight = (name: string) =>
  (name.length > 11 && name.includes(" ")) || /\S{10}/.test(name) ? 0.135 : 0.086;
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

/** The labels under one measured stretch of a closed axis. */
function RunTicks({
  months,
  run,
}: {
  months: readonly Month[];
  run: { from: number; to: number; left: string; width: string };
}) {
  const size = run.to - run.from + 1;
  const januaries = Array.from({ length: size }, (_, i) => run.from + i).filter((i) =>
    months[i]!.month.endsWith("-01"),
  );
  const first = months[run.from]!.month;
  return (
    <div className="@container absolute top-0 h-full" style={{ left: run.left, width: run.width }}>
      {size > 12 ? (
        januaries.map((index, k) => {
          const left = `${((index - run.from) / size) * 100}%`;
          // On the narrowest, the first and the last.
          const room =
            k === 0
              ? ""
              : k === januaries.length - 1
                ? "hidden @min-[3rem]:block"
                : "hidden @min-[8rem]:block";
          return (
            <Fragment key={index}>
              <span className="absolute top-0 h-1 w-px bg-edge" style={{ left }} />
              <span
                data-tick={months[index]!.month}
                className={`absolute top-1.5 whitespace-nowrap text-ink-3 ${room}`}
                style={{ left }}
              >
                {months[index]!.month.slice(0, 4)}
              </span>
            </Fragment>
          );
        })
      ) : (
        <span
          data-tick={first}
          className="absolute top-1.5 left-1/2 flex -translate-x-1/2 flex-col items-center leading-tight whitespace-nowrap text-ink-3 @min-[5.5rem]:flex-row @min-[5.5rem]:gap-[0.25em]"
        >
          {shortPeriodName({ from: first, to: months[run.to]!.month })
            .split(/ (?=\d{4}$)/)
            .map((part) => (
              <span key={part}>{part}</span>
            ))}
        </span>
      )}
    </div>
  );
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
  /** The months that have a place on the chart, which the keys step through. */
  shown: readonly number[];
}) {
  const [focused, setFocused] = useState(false);
  const marked = picked || focused;
  const n = to - from + 1;
  const length = n;
  const all = lines.flatMap(({ series, live }) => [
    live,
    ...shown.map((i) => shareAt(series, months, i) ?? 0),
  ]);
  const scale = axis(Math.max(0, ...all));
  const runs = spans(months, from, to);
  const lost = runs.filter((s) => s.status === "partial");
  // To the end of the history, a straight axis runs on to today.
  const current = to === months.length - 1;
  const after =
    current && readOn ? Math.max(0, monthsBetween(months[to]!.month, readOn.slice(0, 7))) : 0;
  const { closed, regions, place } = timeScale(runs, after, !minimums);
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
  const tight = `${(closed ? 1 : 1.25) + stacked}rem`;
  /** What a closed axis on a phone leaves today's names: what their longest word needs. */
  const word = Math.max(0, ...lines.flatMap((l) => l.series.name.split(" ").map((w) => w.length)));
  const names = `${Math.max(4.875, 1 + word * 0.34)}rem`;
  /** A lost period, in words. */
  const span = (s: { from: number; to: number }, dash: string) =>
    s.to > s.from
      ? `${monthName(months[s.from]!.month)}${dash}${monthName(months[s.to]!.month)}`
      : monthName(months[s.from]!.month);
  const move = (clientX: number, slider: HTMLElement) => {
    const boxes = slider.closest("[data-chart]")!.querySelectorAll("[data-run]");
    onCursor(
      monthAt(
        clientX,
        regions.map((r, i) => {
          const box = boxes[i]!.getBoundingClientRect();
          return { from: r.from, to: r.to, left: box.left, width: box.width };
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
        ? "the archive is incomplete, shares are minimums"
        : "no data";

  /** The labels of a straight time axis: Januaries, or a few months of a period under three years. */
  const years = Array.from({ length }, (_, i) => from + i).filter((i) =>
    length > 30 ? months[i]!.month.endsWith("-01") : (i - from) % Math.ceil(length / 4) === 0,
  );
  const units = length + after;
  const lostWords = lost.map((s) => span(s, "–")).join(", ");

  return (
    <div className="@container">
      <div
        data-chart
        className={styles.chart}
        data-minimums={minimums || undefined}
        data-closed={closed || undefined}
        style={
          {
            "--after": current ? "0px" : "1.5rem",
            "--stack": `${stacked}rem`,
            "--names-room": names,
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

        {/* The periods the archive damaged: closed up to a break in the axis, or, with the
          minimums drawn, at their true width. A gap is shaded without a word: the list below
          gives its reason. */}
        <div aria-hidden="true" className={styles.plot}>
          {regions.map((s) => (
            <div
              key={s.from}
              data-run={s.status}
              data-band={s.status === "ok" ? undefined : s.status}
              className={`@container absolute inset-y-0 flex justify-center ${
                minimums ? "items-end" : "items-center"
              }`}
              style={{
                left: s.left,
                width: s.width,
                background: s.status === "ok" ? undefined : "var(--band)",
              }}
            >
              {closed && s.status !== "ok" && (
                <svg data-break viewBox="0 0 14 12" className={styles.break}>
                  <rect x="3" width="8" height="12" />
                  <path d="M1 11 5 1M9 11 13 1" />
                </svg>
              )}
              {/* Over the plot when minimums are drawn in the band, else in its middle. As
                many words as the width takes in any font; a closed band on a phone has none,
                and the caption under the chart says them. */}
              {s.status === "partial" && (
                <span
                  data-band-label
                  className={`narrow hidden text-center leading-tight whitespace-nowrap text-ink-2 ${
                    closed ? "@min-[4em]:block" : "@min-[2.6em]:block"
                  } ${minimums ? "absolute bottom-full pb-1" : ""}`}
                >
                  <span className="block @min-[6em]:hidden">
                    {months[s.from]!.month.slice(0, 4)}
                    {months[s.to]!.month.slice(0, 4) !== months[s.from]!.month.slice(0, 4) && (
                      <>
                        <br />–{months[s.to]!.month.slice(2, 4)}
                      </>
                    )}
                  </span>
                  <span className={`hidden @min-[6em]:block ${closed ? "" : "@min-[14em]:hidden"}`}>
                    Archive
                    <br />
                    incomplete{closed && ","}
                    <br />
                    {closed && (
                      <>
                        not plotted
                        <br />
                      </>
                    )}
                    {monthName(months[s.from]!.month)}
                    {closed && s.to > s.from && "–"}
                    {s.to > s.from && (
                      <>
                        <br />
                        {!closed && (
                          <>
                            to
                            <br />
                          </>
                        )}
                        {monthName(months[s.to]!.month)}
                      </>
                    )}
                  </span>
                  {!closed && (
                    <span className="hidden @min-[14em]:block">
                      Archive incomplete
                      <br />
                      {span(s, "–")}
                    </span>
                  )}
                </span>
              )}
            </div>
          ))}
        </div>

        <div aria-hidden="true" className={styles.plot}>
          {drawn.map(({ series, slot, segments: parts }) => (
            // One layer per line, so that a new one can be revealed without touching the rest.
            <div
              key={series.slug}
              className={`absolute inset-0 ${still.has(series.slug) ? "" : styles.draw}`}
              data-line={series.slug}
            >
              {/* A closed axis has a box for each measured run; a straight one a box for all. */}
              {(closed
                ? regions.filter((r) => r.status === "ok")
                : [{ from, to, left: "0%", width: `${(length / units) * 100}%` }]
              ).map((box) => {
                const x = (index: number) =>
                  ((index - box.from + 0.5) / (box.to - box.from + 1)) * 100;
                return (
                  <svg
                    key={box.from}
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className={styles.svg}
                    style={{ left: box.left, width: box.width }}
                  >
                    {parts
                      .filter((part) => minimums || part.status === "ok")
                      .filter((part) => {
                        const at = part.points[0]!.index;
                        return at >= box.from && at <= box.to;
                      })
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
          {marked && cursor >= from && cursor <= to && (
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
        <span
          aria-hidden="true"
          data-today
          // On the time axis, under the frame: the chart starts right under its controls.
          className="absolute pt-1.5 pl-1 leading-tight font-semibold"
          style={{ left: "calc(100% - var(--labels))", top: "calc(100% - var(--bottom))" }}
        >
          Today
        </span>

        <div
          aria-hidden="true"
          className={`${styles.plot} @container`}
          style={{ top: "auto", bottom: 0, height: "var(--bottom)" }}
        >
          {/* A closed axis names the years it measured, and a measured stretch of months. */}
          {closed
            ? regions
                .filter((r) => r.status === "ok")
                .map((r) => <RunTicks key={r.from} months={months} run={r} />)
            : years.map((index, k) => {
                const month = months[index]!.month;
                // Every year where the plot has room for them, else every second or fourth one;
                // and none that would run into today's name.
                const room =
                  length > 30 && units - (index - from) < 16
                    ? "hidden @min-[30rem]:block"
                    : length <= 60 || k % 4 === 0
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
                      {length > 30 ? month.slice(0, 4) : monthName(month)}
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
      {/* On a phone, whose bands are too narrow to say it; elsewhere for who cannot see the
        bands. */}
      {lost.length > 0 && (
        <p data-testid="lost-caption" className="pt-1 text-sm text-ink-2 @min-[40rem]:sr-only">
          Archive incomplete, {closed ? "not plotted" : "shares are minimums"}: {lostWords}
        </p>
      )}
    </div>
  );
}
