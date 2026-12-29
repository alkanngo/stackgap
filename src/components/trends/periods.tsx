import type { Comparison } from "@/app/trends/data";
import { Metric } from "@/components/metric";
import type { Line } from "./chart";
import { Mark } from "./mark";
import { percent, periodShare, shortPeriodName, type Month } from "./model";

/**
 * The comparison the data can carry, beside the chart: each line's share in the first and the
 * last year of the first complete period, in the latest complete months and among today's ads.
 */
export function Periods({
  comparison: { before, after },
  months,
  lines,
}: {
  comparison: Comparison;
  months: readonly Month[];
  lines: readonly Line[];
}) {
  const [firstYear, lastYear] = [before.from.slice(0, 4), before.to.slice(0, 4)];
  const columns = [
    { label: firstYear, from: before.from, to: `${firstYear}-12` },
    ...(lastYear === firstYear ? [] : [{ label: lastYear, from: `${lastYear}-01`, to: before.to }]),
    { label: shortPeriodName(after), ...after },
  ];
  return (
    <table data-testid="periods" className="w-full table-fixed text-right text-sm">
      <caption className="pb-1 text-left font-bold">Where the archive is complete</caption>
      <thead>
        <tr className="border-b border-ink text-xs lg:text-sm text-ink-3">
          {columns.map((c) => (
            <th key={c.label} scope="col" className="pb-1 align-bottom font-normal">
              {c.label}
            </th>
          ))}
          <th scope="col" className="pb-1 align-bottom font-normal">
            Today
          </th>
        </tr>
      </thead>
      {lines.map(({ series, slot, live }) => (
        <tbody
          key={series.slug}
          data-skill-periods={series.slug}
          className="border-b border-hairline"
        >
          <tr>
            <th scope="rowgroup" colSpan={columns.length + 1} className="pt-2 text-left">
              <span className="flex items-center gap-2 font-semibold">
                <Mark slot={slot} />
                {series.name}
              </span>
            </th>
          </tr>
          <tr className="whitespace-nowrap">
            {columns.map((c) => {
              const share = periodShare(series, months, c);
              return (
                <td key={c.label} className="pb-2 text-ink-2">
                  {share === null ? (
                    "no data"
                  ) : (
                    <Metric
                      id="trend.period.share"
                      params={{ skill: series.slug, from: c.from, to: c.to }}
                      value={share}
                      format={percent}
                    />
                  )}
                </td>
              );
            })}
            <td className="pb-2 font-bold">
              <Metric
                id="trend.live.share"
                params={{ skill: series.slug }}
                value={live}
                format={percent}
              />
            </td>
          </tr>
        </tbody>
      ))}
    </table>
  );
}
