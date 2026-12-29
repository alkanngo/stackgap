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
import { timeScale } from "./scale";
import styles from "./trends.module.css";

export type Line = { series: Series; slot: number; live: number };

/** Smallest distance between two labels of today's shares, as a share of the plot height. */
const LABEL_GAP = 0.066;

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

function Gridlines({ scale }: { scale: ReturnType<typeof axis> }) {
  return scale.ticks.map((t) => (
    <span
      key={t}
      className={`absolute inset-x-0 h-px ${t === 0 ? "bg-edge" : "bg-hairline"}`}
      style={{ top: `${(1 - t / scale.max) * 100}%` }}
    />
  ));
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
}) {
  const [focused, setFocused] = useState(false);
  const marked = picked || focused;
  const n = to - from + 1;
  const all = lines.flatMap(({ series, live }) => [
    live,
    ...series.ads.slice(from, to + 1).map((_, i) => shareAt(series, months, from + i) ?? 0),
  ]);
  const scale = axis(Math.max(0, ...all));
  const runs = spans(months, from, to);
  // Without minimums there is nothing to draw in a lost period: the complete ones stand apart.
  const { panels, lost, stretches, at, monthAt } = timeScale(runs, !minimums);
  const notDrawn = (index: number) => lost.some((s) => index >= s.from && index <= s.to);
  /** The width between two boundaries, counted in months from the start. */
  const between = (a: number, b: number) => (panels ? `calc(${at(b)} - ${at(a)})` : "100%");
  // A lost period at the end is itself the space before today's panel.
  const endsLost = panels && notDrawn(to);
  /** The middle of a month, on the axis of the whole plot. */
  const middle = (index: number) => at(index - from + 0.5);
  const y = (share: number) => (1 - share / scale.max) * 100;
  const top = (share: number) => `${y(share)}%`;

  const drawn = lines.map((line) => ({
    ...line,
    segments: segments(line.series, months, from, to),
  }));
  const labelY = spread(
    lines.map((l) => y(l.live) / 100),
    LABEL_GAP,
    0.02,
    0.98,
  );

  const move = (clientX: number, box: DOMRect) => {
    onCursor(monthAt(clientX - box.left, box.width));
  };
  const step = (by: number) => onCursor(Math.min(to, Math.max(from, cursor + by)));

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

  /** The labels of the time axis: Januaries, and the first and last month of a short panel. */
  const years = stretches.flatMap((stretch) => {
    const length = stretch.to - stretch.from + 1;
    if (panels && length < 12) return [];
    return Array.from({ length }, (_, i) => stretch.from + i).filter((i) =>
      n > 30 ? months[i]!.month.endsWith("-01") : (i - from) % Math.ceil(n / 4) === 0,
    );
  });
  const short = panels ? stretches.filter((s) => s.to - s.from + 1 < 12) : [];

  return (
    <div className="@container">
      <div
        className={styles.chart}
        data-panels={panels || undefined}
        style={{ "--after": endsLost ? "0px" : "1.5rem" } as React.CSSProperties}
      >
        {/* The periods the archive damaged, shaded up to the top of the chart and named there, out
          of the lines' way. A gap is shaded without a word: the list below gives its reason. */}
        <div aria-hidden="true" className={styles.plot} style={{ top: 0 }}>
          {runs.map((s) =>
            s.status === "ok" || lost.includes(s) ? null : (
              <div
                key={s.from}
                data-band={s.status}
                className="@container absolute inset-y-0"
                style={{
                  left: at(s.from - from),
                  width: `${((s.to - s.from + 1) / n) * 100}%`,
                  background: "var(--band)",
                }}
              >
                {/* Only in a band wide enough for it in any font; the key above the chart says
                  the same at every width. */}
                {s.status === "partial" && (
                  <span
                    data-band-label
                    className="hidden px-1 pt-1.5 text-center leading-tight text-balance text-ink-2 @min-[9rem]:block"
                  >
                    Archive lost text: {minimums ? "at least this much" : "not comparable"}
                  </span>
                )}
              </div>
            ),
          )}
        </div>

        {/* Today's own column, apart from the months: same scale, so the heights compare. */}
        {!panels && <div aria-hidden="true" className={`${styles.gutter} ${styles.column}`} />}

        {/* The scale's figures, once for all panels. */}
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
              {!panels && (
                <span
                  className={`absolute right-0 h-px ${t === 0 ? "bg-edge" : "bg-hairline"}`}
                  style={{ left: "var(--y)" }}
                />
              )}
            </div>
          ))}
        </div>

        {/* In panels, each has its own gridlines and axis, so that nothing crosses the space
            between them, and its name above. */}
        {panels && (
          <>
            <div aria-hidden="true" className={styles.plot}>
              {stretches.map((s) => (
                <div
                  key={s.from}
                  data-panel={months[s.from]!.month}
                  className="absolute inset-y-0"
                  style={{
                    left: at(s.from - from),
                    width: between(s.from - from, s.to - from + 1),
                  }}
                >
                  <Gridlines scale={scale} />
                </div>
              ))}
            </div>
            <div aria-hidden="true" data-panel="today" className={styles.gutter}>
              <Gridlines scale={scale} />
              <span className="narrow absolute inset-x-0 top-full block pt-1.5 text-center text-ink-3">
                open ads
              </span>
            </div>
            <div aria-hidden="true" className={`${styles.plot} @container`}>
              {stretches.map((s) => {
                const [first, last] = [months[s.from]!.month, months[s.to]!.month];
                const title = shortPeriodName({ from: first, to: last });
                const year = title.slice(-4);
                return (
                  <span
                    key={s.from}
                    data-panel-title
                    className="narrow absolute bottom-full flex -translate-x-1/2 flex-col items-center pb-2.5 leading-tight font-semibold whitespace-nowrap @min-[30rem]:flex-row @min-[30rem]:gap-[0.25em]"
                    style={{ left: at((s.from + s.to + 1) / 2 - from) }}
                  >
                    {/* Two lines where a narrow panel's name would reach its neighbour's. */}
                    {title.includes("–") ? (
                      <>
                        <span>{title.slice(0, -5)}</span> <span>{year}</span>
                      </>
                    ) : (
                      title
                    )}
                  </span>
                );
              })}
            </div>
          </>
        )}

        <div aria-hidden="true" className={styles.plot}>
          {drawn.map(({ series, slot, segments: parts }) => (
            // One layer per line, so that a new one can be revealed without touching the rest.
            <div
              key={series.slug}
              className={`absolute inset-0 ${still.has(series.slug) ? "" : styles.draw}`}
              data-line={series.slug}
            >
              {/* One drawing per stretch of the axis: no line can reach across a break. */}
              {stretches.map((stretch) => {
                const length = stretch.to - stretch.from + 1;
                const x = (index: number) => ((index - stretch.from + 0.5) / length) * 100;
                return (
                  <svg
                    key={stretch.from}
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className={styles.svg}
                    style={{
                      left: at(stretch.from - from),
                      width: between(stretch.from - from, stretch.to - from + 1),
                    }}
                  >
                    {parts
                      .filter((part) => minimums || part.status === "ok")
                      .filter((part) => {
                        const first = part.points[0]!.index;
                        return first >= stretch.from && first <= stretch.to;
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
          {/* A month between the panels has no place on them: the readout says it. */}
          {marked && !notDrawn(cursor) && (
            <>
              <div
                data-cursor
                className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink"
                style={{ left: middle(cursor) }}
              />
              {lines.map(({ series, slot }) => {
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

        {/* Where the lines lead: each skill's share of the ads open now. */}
        <div aria-hidden="true" data-live className={styles.gutter}>
          <span
            className="narrow absolute inset-x-0 block text-center font-semibold whitespace-nowrap"
            style={{ bottom: "calc(100% + 0.625rem)" }}
          >
            Today
          </span>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.leaders}>
            {lines.map(({ series, slot, live }, i) => (
              <line
                key={series.slug}
                x1={0}
                y1={y(live)}
                x2={100}
                y2={labelY[i]! * 100}
                stroke={`var(--s${slot})`}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {lines.map(({ series, slot, live }, i) => (
            <Fragment key={series.slug}>
              <span
                data-point={series.slug}
                className="absolute left-1 flex -translate-y-1/2"
                style={{ top: top(live) }}
              >
                <Mark slot={slot} size={13} />
              </span>
              {/* The name stands against its point; the figure too where there is room for both,
                else it is in the skill's chip. */}
              <span
                data-end-label={series.slug}
                className="absolute right-0 left-6 flex -translate-y-1/2 items-baseline gap-1"
                style={{ top: `${labelY[i]! * 100}%` }}
              >
                <span className="narrow shrink-0 font-bold max-md:hidden">
                  <Metric
                    id="trend.live.share"
                    params={{ skill: series.slug }}
                    value={live}
                    format={percent}
                  />
                </span>
                <span className="narrow truncate max-md:font-semibold">{series.name}</span>
              </span>
            </Fragment>
          ))}
        </div>

        <div
          aria-hidden="true"
          className={`${styles.plot} @container`}
          style={{ top: "auto", bottom: 0, height: "var(--bottom)" }}
        >
          {years.map((index, k) => {
            const month = months[index]!.month;
            const label = n > 30 ? month.slice(0, 4) : monthName(month);
            // By the width of the plot: every year, every second one, or every fourth.
            const room =
              n <= 60 || k % 4 === 0 || (panels && k % 2 === 0)
                ? ""
                : k % 2
                  ? "hidden @min-[23rem]:block"
                  : "hidden @min-[11rem]:block";
            return (
              <span
                key={index}
                className={`absolute top-1.5 text-ink-3 ${room}`}
                style={{ left: at(index - from) }}
              >
                {label}
              </span>
            );
          })}
          {short.map((s) => (
            <span
              key={s.from}
              className="absolute top-1.5 hidden justify-between text-ink-3 @min-[30rem]:flex"
              style={{ left: at(s.from - from), width: between(s.from - from, s.to - from + 1) }}
            >
              <span>{monthName(months[s.from]!.month).slice(0, 3)}</span>
              {s.to > s.from && <span>{monthName(months[s.to]!.month).slice(0, 3)}</span>}
            </span>
          ))}
        </div>

        <div className={styles.plot}>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Month shown in the readout"
            aria-valuemin={0}
            aria-valuemax={n - 1}
            aria-valuenow={cursor - from}
            aria-valuetext={`${monthName(month.month)}, ${quality}. ${values}`}
            className={styles.slider}
            onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
            onBlur={() => setFocused(false)}
            onPointerDown={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerMove={(e) => {
              // A mouse reads by hovering; a finger or pen while it is down.
              if (e.pointerType === "mouse" || e.buttons > 0) {
                move(e.clientX, e.currentTarget.getBoundingClientRect());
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
                Home: -n,
                End: n,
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
    </div>
  );
}
