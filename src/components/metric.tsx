import { formatCount } from "@/lib/format";
import type { MetricParams } from "@/lib/metrics/bind";

export { formatCount };

/**
 * Every number from the database goes through here. `id` names the query in
 * src/lib/metrics/registry.ts and `params` what verify:numbers passes to it;
 * `data-value` is the raw, unformatted value.
 */
export function Metric<Value extends number | string>({
  id,
  params,
  value,
  format,
  className,
}: {
  id: string;
  params?: MetricParams;
  value: Value;
  format?: (value: Value) => string;
  className?: string;
}) {
  return (
    <data
      value={value}
      data-metric={id}
      data-metric-params={params && JSON.stringify(params)}
      data-value={value}
      className={className}
    >
      {format ? format(value) : typeof value === "number" ? formatCount(value) : value}
    </data>
  );
}
