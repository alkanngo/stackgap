"use client";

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
  type Month,
  type Series,
} from "./model";
import styles from "./trends.module.css";

export type Line = { series: Series; slot: number; live: number };

/** Smallest distance between two end labels, as a share of the plot height. */
const LABEL_GAP = 0.062;

const SPAN_WORD = { ok: "complete", partial: "incomplete", gap: "no data" } as const;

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
  highlight,
}: {
  months: readonly Month[];
  range: [number, number];
  lines: readonly Line[];
  cursor: number;
  onCursor: (index: number) => void;
  highlight: string | null;
}) {
  const n = to - from + 1;
  const all = lines.flatMap(({ series, live }) => [
    live,
    ...series.ads.slice(from, to + 1).map((_, i) => shareAt(series, months, from + i) ?? 0),
  ]);
  const scale = axis(Math.max(0, ...all));
  const x = (index: number) => ((index - from + 0.5) / n) * 100;
  const y = (share: number) => (1 - share / scale.max) * 100;
  const top = (share: number) => `${y(share)}%`;
  const faded = (slug: string) => (highlight && highlight !== slug ? styles.faded : "");

  const drawn = lines.map((line) => ({
    ...line,
    segments: segments(line.series, months, from, to),
  }));
  const ends = drawn.flatMap((line) => {
    const last = line.segments[line.segments.length - 1]?.points.at(-1);
    return last ? [{ ...line, end: last }] : [];
  });
  const labelY = spread(
    ends.map((e) => y(e.end.share) / 100),
    LABEL_GAP,
    0,
    1,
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
      {/* Which months can be compared, above the plot: a solid bar or a broken one. */}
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
                    s.status === "ok" ? "font-semibold" : "text-ink-3"
                  }`}
                >
                  {SPAN_WORD[s.status]}
                </span>
              )}
              <span
                className="mx-px block"
                style={
                  s.status === "ok"
                    ? { height: 6, background: "var(--ink)" }
                    : { height: 0, borderTop: "2px dashed var(--ink-3)", marginBlock: 2 }
                }
              />
            </div>
          );
        })}
      </div>

      <div aria-hidden="true" className={styles.plot}>
        {spans(months, from, to).map((s) =>
          s.status === "ok" ? null : (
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

      {/* Grid and scale, across the plot and the live column. */}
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
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.svg}>
          {drawn.map(({ series, slot, segments: parts }) => (
            <g key={series.slug} className={faded(series.slug)} data-line={series.slug}>
              {parts.map((part) => (
                <path
                  key={part.points[0]!.index}
                  className={styles.line}
                  data-status={part.status}
                  stroke={`var(--s${slot})`}
                  d={part.points
                    .map((p, i) => `${i ? "L" : "M"}${x(p.index)} ${y(p.share)}`)
                    .join("")
                    // A single month has no length: a zero-length stroke with round caps is a dot.
                    .concat(part.points.length === 1 ? "h0.01" : "")}
                />
              ))}
            </g>
          ))}
        </svg>
        <div
          className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink"
          style={{ left: `${x(cursor)}%` }}
        />
        {lines.map(({ series, slot }) => {
          const share = shareAt(series, months, cursor);
          return share === null ? null : (
            <span
              key={series.slug}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface p-0.5 ${faded(series.slug)}`}
              style={{ left: `${x(cursor)}%`, top: top(share) }}
            >
              <Mark slot={slot} />
            </span>
          );
        })}
      </div>

      <div aria-hidden="true" className={styles.gutter}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.svg}>
          {ends.map((e, i) => (
            <line
              key={e.series.slug}
              className={faded(e.series.slug)}
              x1={0}
              y1={y(e.end.share)}
              x2={9}
              y2={labelY[i]! * 100}
              stroke={`var(--s${e.slot})`}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {ends.map((e, i) => (
          <span
            key={e.series.slug}
            data-end-label={e.series.slug}
            className={`absolute right-0.5 flex -translate-y-1/2 items-center gap-1 ${faded(e.series.slug)}`}
            style={{ top: `${labelY[i]! * 100}%`, left: "10%" }}
          >
            <Mark slot={e.slot} size={9} />
            <span className="narrow truncate font-semibold">{e.series.name}</span>
          </span>
        ))}
      </div>

      <div aria-hidden="true" data-live className={`${styles.live} border-l border-ink bg-surface`}>
        <span
          className="narrow absolute inset-x-0 block text-center font-semibold"
          style={{ bottom: "calc(100% + 0.625rem)" }}
        >
          <span className="hidden md:inline">Open </span>today
        </span>
        {/* Complete texts, so the same solid bar as the complete months. */}
        <span
          className="absolute inset-x-0.5 h-1.5 bg-ink"
          style={{ bottom: "calc(100% + 0.25rem)" }}
        />
        {scale.ticks.map((t) => (
          <span
            key={t}
            className={`absolute inset-x-0 h-px ${t === 0 ? "bg-edge" : "bg-hairline"}`}
            style={{ top: top(t) }}
          />
        ))}
        {lines.map(({ series, slot, live }) => (
          <span
            key={series.slug}
            className={`absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 ${faded(series.slug)}`}
            style={{ top: top(live) }}
          >
            <Mark slot={slot} size={12} />
          </span>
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
            step(by);
          }}
        />
      </div>
    </div>
  );
}
