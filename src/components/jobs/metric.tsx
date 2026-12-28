import { formatCount } from "@/components/metric";
import type { MetricParams } from "@/lib/metrics/bind";

/** `<Metric>` for a query with parameters (src/lib/metrics/README.md). */
export function ParamMetric({
  id,
  params,
  value,
  format = formatCount,
  className,
}: {
  id: string;
  params: MetricParams;
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  return (
    <data
      value={value}
      data-metric={id}
      data-metric-params={JSON.stringify(params)}
      data-value={value}
      className={className}
    >
      {format(value)}
    </data>
  );
}
