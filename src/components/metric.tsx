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
  value,
  format = formatCount,
  className,
}: {
  id: string;
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  return (
    <data value={value} data-metric={id} data-value={value} className={className}>
      {format(value)}
    </data>
  );
}
