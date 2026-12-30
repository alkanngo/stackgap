import { useLayoutEffect, useRef } from "react";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import type { Comparison } from "@/app/trends/data";
import type { Line } from "./chart";
import { Mark } from "./mark";
import {
  axis,
  clearOfMarks,
  percent,
  periodShare,
  shortPeriodName,
  spread,
  type Month,
} from "./model";
import styles from "./trends.module.css";

/** The height of a written value, as a share of the plot's, with a little air. */
const VALUE = 0.056;
/** From the middle of a mark to the nearest a value's middle may come. */
const CLEAR = VALUE / 2 + 0.026;

/** From a mark's middle to its value beside it, and a pixel before the frame. */
const BESIDE = 7;
/** The same after the last mark where its name is written: the value's offset, and 8 px clear. */
const NAMED = 16;

/**
 * Makes the room beside the first and the last column what the widest value there takes, as this
 * font sets it, so that none leaves the frame; and again when one changes its width. After the
 * last, a wide chart names the lines, and there the columns take all that the names leave.
 */
function makeRoom(chart: HTMLElement): (() => void) | undefined {
  if (typeof ResizeObserver === "undefined") return;
  const frame = chart.querySelector("[data-frame]")!;
  const columns = chart.querySelector("[data-columns]")!;
  const count = chart.querySelectorAll("[data-period]").length;
  const first = [...chart.querySelectorAll<HTMLElement>('[data-end="first"]')];
  const last = [...chart.querySelectorAll<HTMLElement>('[data-end="last"]')];
  const fit = () => {
    chart.style.removeProperty("--before");
    chart.style.removeProperty("--past");
    const all = frame.getBoundingClientRect();
    const own = columns.getBoundingClientRect();
    const least = { before: own.left - all.left, past: all.right - own.right };
    const widest = (values: HTMLElement[]) =>
      Math.max(0, ...values.map((v) => v.getBoundingClientRect().width));
    const named = last.some((v) => v.nextElementSibling?.checkVisibility());
    const need = {
      before: widest(first) + BESIDE,
      past: named ? widest(last.map((v) => v.parentElement!)) + NAMED : widest(last) + BESIDE,
    };
    // Without names the stylesheet's room is the least: the period under the column needs it.
    const floor = named ? BESIDE : least.past;
    let { before, past } = least;
    // The columns narrow as the sides widen: a few rounds settle it.
    for (let round = 0; round < 4; round++) {
      const half = (all.width - before - past) / count / 2;
      before = Math.max(least.before, need.before - half);
      past = Math.max(floor, need.past - half);
    }
    if (before > least.before) chart.style.setProperty("--before", `${Math.ceil(before)}px`);
    if (past !== least.past) chart.style.setProperty("--past", `${Math.ceil(past)}px`);
  };
  const observer = new ResizeObserver(fit);
  for (const el of [chart, ...first, ...last]) observer.observe(el);
  fit();
  return () => observer.disconnect();
}

type Column = { key: string; label: readonly string[]; range: { from: string; to: string } | null };

/** Each year of the first complete period, the latest complete months, and today's ads. */
export function periodColumns({ before, after }: Comparison): Column[] {
  const first = Number(before.from.slice(0, 4));
  const years = Array.from({ length: Number(before.to.slice(0, 4)) - first + 1 }, (_, i) => {
    const year = String(first + i);
    const from = `${year}-01` < before.from ? before.from : `${year}-01`;
    const to = `${year}-12` > before.to ? before.to : `${year}-12`;
    return { key: year, label: [year], range: { from, to } };
  });
  const name = shortPeriodName(after);
  const split = / (\d{4})$/.exec(name);
  const latest = split ? [name.slice(0, split.index), split[1]!] : [name];
  return [
    ...years,
    { key: name, label: latest, range: { from: after.from, to: after.to } },
    { key: "Today", label: ["Today"], range: null },
  ];
}

/**
 * The comparison the data can carry: each line's share in the periods whose texts are complete
 * and among today's ads, evenly spaced. A dashed stretch crosses the months whose text was lost.
 */
export function PeriodChart({
  comparison,
  months,
  lines,
  still,
}: {
  comparison: Comparison;
  months: readonly Month[];
  lines: readonly Line[];
  /** Lines already there; the others are drawn in. */
  still: ReadonlySet<string>;
}) {
  const chart = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => makeRoom(chart.current!));
  const columns = periodColumns(comparison);
  const n = columns.length;
  const last = n - 1;
  /** Each line's value in each column; null where no ad of the period was read. */
  const values = lines.map(({ series, live }) =>
    columns.map((c) => (c.range ? periodShare(series, months, c.range) : live)),
  );
  // Some headroom, so that the highest value stands over its mark.
  const scale = axis(Math.max(0, ...values.flat().map((v) => v ?? 0)) * 1.08);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (share: number) => 1 - share / scale.max;
  const top = (at: number) => `${at * 100}%`;

  // At the two ends the values stand beside the marks, spread where they would meet; between,
  // they stand over or under them.
  const places = columns.map((_, i) => {
    const has = lines
      .flatMap((_, l) => (values[l]![i] == null ? [] : [{ l, at: y(values[l]![i]!) }]))
      .sort((a, b) => a.at - b.at);
    const marks = has.map((h) => h.at);
    const placed =
      i === 0 || i === last
        ? spread(
            marks,
            // A long name takes a second line.
            has.map(({ l }) => (i && lines[l]!.series.name.length > 14 ? 2.1 : 1.15) * VALUE),
            0,
            1,
          )
        : clearOfMarks(marks, VALUE, CLEAR);
    return new Map(has.map(({ l }, k) => [l, placed[k]!]));
  });
  /**
   * All values between the ends where few lines leave room: two on a plot that is wide enough
   * for them, three on a wide one.
   */
  const between =
    lines.length <= 2
      ? "hidden @min-[20rem]:block"
      : lines.length === 3
        ? "hidden @min-[40rem]:block"
        : "hidden";

  return (
    <div className="@container">
      <div ref={chart} className={styles.chart} data-periods>
        <div
          aria-hidden="true"
          data-number-source="axis scale"
          className="absolute inset-x-0"
          style={{ top: "var(--top)", bottom: "var(--bottom)" }}
        >
          {scale.ticks.map((t) => (
            <div key={t} className="absolute inset-x-0" style={{ top: top(y(t)) }}>
              <span
                className="absolute left-0 -translate-y-1/2 text-right text-ink-3"
                style={{ width: "calc(var(--y) - 0.375rem)" }}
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

        <div aria-hidden="true" data-columns className={`${styles.columns} @container`}>
          {/* The columns are not to scale in time: the axis is broken before the latest months and
            before today, as by month. */}
          {[n - 2, n - 1].map((i) => (
            <svg
              key={i}
              data-break
              viewBox="0 0 14 12"
              className={styles.break}
              style={{ left: `calc(${(i / n) * 100}% - 7px)` }}
            >
              <rect x="3" width="8" height="12" />
              <path d="M1 11 5 1M9 11 13 1" />
            </svg>
          ))}
          {lines.map(({ series, slot }, l) => (
            <div
              key={series.slug}
              data-line={series.slug}
              className={`absolute inset-0 ${still.has(series.slug) ? "" : styles.draw}`}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.wide}>
                {columns.slice(1).map((c, k) => {
                  const a = values[l]![k];
                  const b = values[l]![k + 1];
                  if (a == null || b == null) return null;
                  // The last two stretches cross months whose text was lost.
                  const lost = k >= last - 2;
                  return (
                    <path
                      key={c.key}
                      data-lost={lost || undefined}
                      className={lost ? styles.bridge : styles.line}
                      stroke={`var(--s${slot})`}
                      d={`M${x(k)} ${y(a) * 100}L${x(k + 1)} ${y(b) * 100}`}
                    />
                  );
                })}
              </svg>
              {columns.map((c, i) => {
                const share = values[l]![i];
                return share == null ? null : (
                  <span
                    key={c.key}
                    data-mark={series.slug}
                    className="absolute flex -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${x(i)}%`, top: top(y(share)) }}
                  >
                    <Mark slot={slot} />
                  </span>
                );
              })}
            </div>
          ))}
          {/* From a mark to its value, where the value had to give way. */}
          {[0, last].map((i) =>
            lines.map(({ series, slot }, l) => {
              const share = values[l]![i];
              const at = places[i]!.get(l);
              return share == null || at === undefined ? null : (
                <svg
                  key={`${series.slug} ${i}`}
                  data-leader={series.slug}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className={styles.leader}
                  style={{ left: `calc(${x(i)}% ${i ? "+ 0.125rem" : "- 0.375rem"})` }}
                >
                  <line
                    x1={0}
                    x2={100}
                    y1={(i ? y(share) : at) * 100}
                    y2={(i ? at : y(share)) * 100}
                    stroke={`var(--s${slot})`}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              );
            }),
          )}
          {columns.map((c, i) =>
            lines.map(({ series }, l) => {
              const share = values[l]![i];
              const params = c.range ? { skill: series.slug, ...c.range } : { skill: series.slug };
              const place =
                i === 0
                  ? { left: `calc(${x(i)}% - 0.375rem)`, translate: "-100% -50%" }
                  : i === last
                    ? { left: `calc(${x(i)}% + 0.375rem)`, translate: "0 -50%" }
                    : { left: `${x(i)}%`, translate: "-50% -50%" };
              return share == null ? null : (
                <span
                  key={`${series.slug} ${c.key}`}
                  data-value-label={series.slug}
                  data-end={i === 0 ? "first" : undefined}
                  className={`${styles.value} absolute leading-none ${i === 0 || i === last ? "" : between} ${i === last ? styles.named : "whitespace-nowrap"}`}
                  style={{ ...place, top: top(places[i]!.get(l)!) }}
                >
                  <span
                    data-end={i === last ? "last" : undefined}
                    className="font-semibold whitespace-nowrap"
                  >
                    <Metric
                      id={c.range ? "trend.period.share" : "trend.live.share"}
                      params={params}
                      value={share}
                      format={percent}
                    />
                  </span>
                  {/* A wide chart names each line at its end; a narrow one has the chips. */}
                  {i === last && (
                    <span
                      data-end-name={series.slug}
                      className="narrow hidden min-w-0 break-words @min-[40rem]:block"
                    >
                      {series.name}
                    </span>
                  )}
                </span>
              );
            }),
          )}
        </div>

        <div aria-hidden="true" className={styles.under}>
          {columns.map((c, i) => (
            <span
              key={c.key}
              data-period={c.key}
              className="narrow absolute top-1.5 flex -translate-x-1/2 flex-col items-center leading-tight whitespace-nowrap @min-[40rem]:flex-row @min-[40rem]:gap-[0.25em]"
              style={{ left: `${x(i)}%` }}
            >
              {/* On the narrowest the months of the latest period stand one over the other. */}
              <span className="flex flex-col items-center @min-[26rem]:flex-row">
                {c.label[0]!.split(/(?<=–)/).map((part) => (
                  <span key={part}>{part}</span>
                ))}
              </span>
              {c.label[1] && <span>{c.label[1]}</span>}
            </span>
          ))}
        </div>
      </div>
      {/* After the chart, not in it: however it wraps, it stands under the periods' names. */}
      <p data-testid="not-shown" className={styles.lost}>
        <span aria-hidden="true" className={styles.keyBridge} /> archive incomplete for the months
        between
      </p>

      {/* A table takes no width of one pixel: the box around it does. */}
      <div className="sr-only">
        <table>
          <caption>Share of ads naming each skill, by period</caption>
          <thead>
            <tr>
              <th scope="col">Skill</th>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  {c.key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map(({ series }, l) => (
              <tr key={series.slug} data-skill-periods={series.slug}>
                <th scope="row">{series.name}</th>
                {columns.map((c, i) => {
                  const share = values[l]![i];
                  return (
                    <td key={c.key}>
                      {share == null ? (
                        "no data"
                      ) : c.range ? (
                        <Metric
                          id="trend.period.share"
                          params={{ skill: series.slug, ...c.range }}
                          value={share}
                          format={percent}
                        />
                      ) : (
                        <Metric
                          id="trend.live.share"
                          params={{ skill: series.slug }}
                          value={share}
                          format={percent}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
