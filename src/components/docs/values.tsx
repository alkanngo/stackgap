import { formatCount } from "@/components/metric";
import type { MetricParams } from "@/lib/metrics/bind";

/**
 * A number from the registry that depends on parameters, or a value that is not a number.
 * The attributes are the ones verify:numbers reads.
 */
export function QueryValue({
  id,
  params,
  value,
  format = (v) => (typeof v === "number" ? formatCount(v) : v),
}: {
  id: string;
  params?: MetricParams;
  value: number | string;
  format?: (value: number | string) => string;
}) {
  return (
    <data
      value={value}
      data-metric={id}
      data-metric-params={params ? JSON.stringify(params) : undefined}
      data-value={value}
    >
      {format(value)}
    </data>
  );
}

/** A digit that is not a count from the database: says where it comes from. */
export function Fixed({ source, children }: { source: string; children: React.ReactNode }) {
  return <span data-number-source={source}>{children}</span>;
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export const formatDay = (iso: string) => DATE.format(new Date(iso));
export const formatInstant = (iso: string) =>
  `${formatDay(iso)}, ${TIME.format(new Date(iso))} UTC`;
