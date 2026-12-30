import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import type { Comparison } from "@/app/trends/data";
import type { Line } from "./chart";
import { Mark } from "./mark";
import { axis, percent, periodShare, shortPeriodName, spread, type Month } from "./model";
import styles from "./trends.module.css";

/** The height of a written value and of a name, as shares of the plot's height. */
const VALUE = 0.062;
const NAME = 0.075;
/** From a mark to the middle of its value, as a share of the plot's height. */
const OFF = 0.052;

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
  const columns = periodColumns(comparison);
  const n = columns.length;
  const last = n - 1;
  /** Each line's value in each column; null where no ad of the period was read. */
  const values = lines.map(({ series, live }) =>
    columns.map((c) => (c.range ? periodShare(series, months, c.range) : live)),
  );
  // Some headroom, so that the highest value stands over its mark.
  const scale = axis(Math.max(0, ...values.flat().map((v) => v ?? 0)) * 1.12);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (share: number) => 1 - share / scale.max;
  const top = (at: number) => `${at * 100}%`;

  // A value stands over its mark; under it where the mark above is near and there is more room
  // below, as for the lowest of several.
  const places = columns.map((_, i) => {
    const has = lines
      .flatMap((_, l) => (values[l]![i] == null ? [] : [{ l, at: y(values[l]![i]!) }]))
      .sort((a, b) => a.at - b.at);
    const wanted = has.map(({ at }, k) => {
      const over = k ? at - has[k - 1]!.at : Infinity;
      const under = k < has.length - 1 ? has[k + 1]!.at - at : Infinity;
      const lowest = k > 0 && k === has.length - 1;
      const below = at < 1 - 2 * OFF && (lowest || (over < 2 * OFF && under >= over));
      return at + (below ? OFF : -OFF);
    });
    const placed = spread(
      wanted,
      wanted.map(() => VALUE),
      0,
      1,
    );
    return new Map(has.map(({ l }, k) => [l, placed[k]!]));
  });
  const names = spread(
    values.map((v) => y(v[last] ?? 0)),
    values.map(() => NAME),
    0,
    1,
  );
  /** All values where few lines and a wide enough plot leave room; else the first and last. */
  const shown = (i: number) =>
    i === 0 || i === last ? "" : lines.length <= 3 ? "hidden @min-[17rem]:block" : "hidden";

  return (
    <div className="@container">
      <div className={styles.chart} data-periods>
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

        <div aria-hidden="true" className={`${styles.columns} @container`}>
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
          {columns.map((c, i) =>
            lines.map(({ series }, l) => {
              const share = values[l]![i];
              return share == null ? null : (
                <span
                  key={`${series.slug} ${c.key}`}
                  data-value-label={series.slug}
                  data-column-of={i}
                  className={`${styles.value} absolute -translate-x-1/2 -translate-y-1/2 leading-none font-semibold whitespace-nowrap ${shown(i)}`}
                  style={{ left: `${x(i)}%`, top: top(places[i]!.get(l)!) }}
                >
                  {c.range ? (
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
                </span>
              );
            }),
          )}
          {/* A wide chart names each line at its end; a narrow one has the names in the chips. */}
          {lines.map(({ series }, l) => (
            <span
              key={series.slug}
              data-end-name={series.slug}
              className="narrow absolute right-0 hidden -translate-y-1/2 leading-tight break-words @min-[40rem]:block"
              style={{
                left: `calc(${x(last)}% + 1.75rem)`,
                right: "calc(-1 * var(--names) + 0.25rem)",
                top: top(names[l]!),
              }}
            >
              {series.name}
            </span>
          ))}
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
              <span className="flex flex-col items-center @min-[20rem]:flex-row">
                {c.label[0]!.split(/(?<=–)/).map((part) => (
                  <span key={part}>{part}</span>
                ))}
              </span>
              {c.label[1] && <span>{c.label[1]}</span>}
            </span>
          ))}
        </div>
        <p data-testid="not-shown" className={styles.lost}>
          <span aria-hidden="true" className={styles.keyBridge} /> ad text lost for the months
          between
        </p>
      </div>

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
