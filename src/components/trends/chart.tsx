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
  spans,
  spread,
  floorArea,
  floorArrows,
  MAX_AREAS,
  yearlyFloors,
  type Month,
  type Series,
} from "./model";
import styles from "./trends.module.css";

export type Line = { series: Series; slot: number; live: number };

/** The pooled share of a complete period, written on the chart when it shows one skill. */
export type PeriodShare = { from: string; to: string; share: number };

/** Smallest distance between two labels of today's shares, as a share of the plot height. */
const LABEL_GAP = 0.066;

const SPAN_WORD = { ok: "complete", partial: "↑ at least", gap: "no data" } as const;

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
  periods,
}: {
  months: readonly Month[];
  range: [number, number];
  lines: readonly Line[];
  cursor: number;
  onCursor: (index: number) => void;
  /** Lines already there; the others are drawn in. */
  still: ReadonlySet<string>;
  /** Whether the visitor chose the month; until then no month is marked on the plot. */
  picked: boolean;
  periods: readonly PeriodShare[];
}) {
  const [focused, setFocused] = useState(false);
  const marked = picked || focused;
  const n = to - from + 1;
  const all = lines.flatMap(({ series, live }) => [
    live,
    ...series.ads.slice(from, to + 1).map((_, i) => shareAt(series, months, from + i) ?? 0),
  ]);
  // A period's figure stands above its highest month, so it needs room there.
  const marks = periods.flatMap((p) => {
    const a = months.findIndex((m) => m.month === p.from);
    const b = months.findIndex((m) => m.month === p.to);
    const series = lines[0]?.series;
    if (!series || a < from || b > to) return [];
    const high = Math.max(
      ...months.slice(a, b + 1).map((_, i) => shareAt(series, months, a + i) ?? 0),
    );
    return [{ ...p, skill: series.slug, middle: (a + b) / 2, high }];
  });
  const scale = axis(Math.max(0, ...all, ...marks.map((m) => m.high * 1.2)));
  const x = (index: number) => ((index - from + 0.5) / n) * 100;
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
    const at = Math.floor(((clientX - box.left) / box.width) * n);
    onCursor(from + Math.min(n - 1, Math.max(0, at)));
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
        ? "incomplete texts, shares are minimums"
        : "no data";

  const years = Array.from({ length: n }, (_, i) => from + i).filter((i) =>
    n > 30 ? months[i]!.month.endsWith("-01") : (i - from) % Math.ceil(n / 4) === 0,
  );

  return (
    <div className={styles.chart}>
      {/* Which months can be compared, above the plot: a thin solid band or a dotted one. */}
      <div
        aria-hidden="true"
        className={styles.plot}
        style={{ top: 0, bottom: "auto", height: "var(--top)" }}
      >
        {spans(months, from, to).map((s) => {
          const width = ((s.to - s.from + 1) / n) * 100;
          return (
            <div
              key={s.from}
              data-span={s.status}
              className="@container absolute bottom-1.5 text-center"
              style={{ left: `${((s.from - from) / n) * 100}%`, width: `${width}%` }}
            >
              {width >= 17 && (
                <span
                  className={`narrow hidden @min-[3.25rem]:block ${
                    s.status === "ok" ? "text-ink-2" : "text-ink-3"
                  }`}
                >
                  {SPAN_WORD[s.status]}
                  {s.status === "partial" && (
                    <span className="hidden @min-[10rem]:inline">, ad texts lost</span>
                  )}
                </span>
              )}
              <span
                className="mx-px block"
                style={
                  s.status === "ok"
                    ? { height: 2, background: "var(--ink-3)" }
                    : { height: 0, borderTop: "2px dotted var(--ink-3)" }
                }
              />
            </div>
          );
        })}
      </div>

      <div aria-hidden="true" className={styles.plot}>
        {spans(months, from, to).map((s) =>
          s.status !== "gap" ? null : (
            <div
              key={s.from}
              data-band={s.status}
              className="absolute inset-y-0"
              style={{
                left: `${((s.from - from) / n) * 100}%`,
                width: `${((s.to - s.from + 1) / n) * 100}%`,
                background: "var(--band)",
              }}
            />
          ),
        )}
      </div>

      {/* Today's own column, apart from the months: same scale, so the heights compare. */}
      <div aria-hidden="true" className={`${styles.gutter} ${styles.column}`} />

      {/* Grid and scale, across the plot and today's column. */}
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
              className={`absolute right-0 h-px ${t === 0 ? "bg-edge" : "bg-hairline"}`}
              style={{ left: "var(--y)" }}
            />
          </div>
        ))}
      </div>

      <div aria-hidden="true" className={styles.plot}>
        {drawn.map(({ series, slot, segments: parts }) => (
          // One drawing per line, so that a new one can be revealed without touching the rest.
          <svg
            key={series.slug}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className={`${styles.svg} ${still.has(series.slug) ? "" : styles.draw}`}
            data-line={series.slug}
          >
            {parts.map((part) =>
              part.status === "partial" && drawn.length > MAX_AREAS ? (
                // A short bar per year with a stroke upwards: at least this, and not a line.
                <path
                  key={part.points[0]!.index}
                  className={styles.floorMark}
                  data-status="partial"
                  stroke={`var(--s${slot})`}
                  d={yearlyFloors(part.points, months)
                    .map((f) => {
                      const left = x(f.first - 0.25);
                      const right = x(f.last + 0.25);
                      return `M${left} ${y(f.share)}L${right} ${y(f.share)}M${(left + right) / 2} ${y(f.share)}l0 -3`;
                    })
                    .join("")}
                />
              ) : part.status === "partial" ? (
                // Only a floor is known: filled from zero, with no line along the top.
                <path
                  key={part.points[0]!.index}
                  className={styles.floor}
                  data-status="partial"
                  fill={`var(--s${slot})`}
                  d={floorArea(part.points, x, y)}
                />
              ) : (
                <path
                  key={part.points[0]!.index}
                  className={styles.line}
                  data-status="ok"
                  stroke={`var(--s${slot})`}
                  d={part.points
                    .map((p, i) => `${i ? "L" : "M"}${x(p.index)} ${y(p.share)}`)
                    .join("")
                    // A single month has no length: a zero-length stroke with round caps is a dot.
                    .concat(part.points.length === 1 ? "h0.01" : "")}
                />
              ),
            )}
          </svg>
        ))}
        {/* "The true value is above": said on the floors themselves while they are few. */}
        {drawn.length <= MAX_AREAS &&
          drawn.flatMap(({ series, slot, segments: parts }) =>
            parts
              .filter((part) => part.status === "partial")
              .flatMap((part) => floorArrows(part.points, months))
              .map((a) => (
                <span
                  key={`${series.slug}-${a.index}`}
                  data-floor-arrow
                  className="absolute -translate-x-1/2 -translate-y-full text-base leading-none font-bold"
                  style={{ left: `${x(a.index)}%`, top: top(a.share), color: `var(--s${slot})` }}
                >
                  ↑
                </span>
              )),
          )}
        {marks.map((m) => (
          <span
            key={m.from}
            data-period={m.from}
            className="narrow absolute -translate-x-1/2 -translate-y-full pb-1 whitespace-nowrap"
            style={{ left: `${x(m.middle)}%`, top: top(m.high) }}
          >
            <b>
              <Metric
                id="trend.period.share"
                params={{ skill: m.skill, from: m.from, to: m.to }}
                value={m.share}
                format={percent}
              />
            </b>{" "}
            avg
          </span>
        ))}
        {marked && (
          <>
            <div
              data-cursor
              className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink"
              style={{ left: `${x(cursor)}%` }}
            />
            {lines.map(({ series, slot }) => {
              const share = shareAt(series, months, cursor);
              return share === null ? null : (
                <span
                  key={series.slug}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface p-0.5"
                  style={{ left: `${x(cursor)}%`, top: top(share) }}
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
          Open today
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
            {/* The figure sits against its point; the name follows where there is room. */}
            <span
              data-end-label={series.slug}
              className="absolute right-0 left-6 flex -translate-y-1/2 items-baseline gap-1"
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
              <span className="narrow truncate max-md:hidden">{series.name}</span>
            </span>
          </Fragment>
        ))}
      </div>

      <div
        aria-hidden="true"
        className={`${styles.plot} @container`}
        style={{ top: "auto", bottom: 0, height: "var(--bottom)" }}
      >
        {years.map((i, k) => {
          const label = n > 30 ? months[i]!.month.slice(0, 4) : monthName(months[i]!.month);
          // By the width of the plot: every year, every second one, or every fourth.
          const room =
            n <= 60 || k % 4 === 0
              ? ""
              : k % 2
                ? "hidden @min-[23rem]:block"
                : "hidden @min-[11rem]:block";
          return (
            <span
              key={i}
              className={`absolute top-1.5 text-ink-3 ${room}`}
              style={{ left: `${((i - from) / n) * 100}%` }}
            >
              {label}
            </span>
          );
        })}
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
  );
}
