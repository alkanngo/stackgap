const integer = new Intl.NumberFormat("en-GB");

export function formatCount(n: number): string {
  return integer.format(n);
}

/**
 * Every number in the UI goes through here. `id` names the query in
 * src/lib/metrics/registry.ts; `data-value` is the raw, unformatted value.
 */
export function Metric({
  id,
  params,
  value,
  format = formatCount,
  className,
}: {
  id: string;
  /** For a parameterised query: what verify:numbers passes to it. */
  params?: Record<string, unknown>;
  value: number;
  format?: (value: number) => string;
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
      {format(value)}
    </data>
  );
}
