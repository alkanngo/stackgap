/** Turns the parameters of a metric into query values. Used by the app and by verify:numbers. */
import type { MetricDefinition } from "../../contract/metrics";

export type MetricParams = Record<string, unknown>;
export type BoundValue = string | number | boolean | null;

/** A list as a PostgreSQL array literal, so that every driver binds it the same way. */
function arrayLiteral(items: readonly unknown[]): string {
  const quoted = items.map((item) => `"${String(item).replace(/[\\"]/g, "\\$&")}"`);
  return `{${quoted.join(",")}}`;
}

/** Values for `$1`, `$2`, ... in the order of the schema's keys. Throws on wrong parameters. */
export function bindParams(metric: MetricDefinition, params: MetricParams = {}): BoundValue[] {
  if (!metric.params) {
    if (Object.keys(params).length > 0) throw new Error(`Metric ${metric.id} takes no parameters`);
    return [];
  }
  const parsed = metric.params.strict().parse(params) as MetricParams;
  return Object.keys(metric.params.shape).map((key) => {
    const value = parsed[key] ?? null;
    return Array.isArray(value) ? arrayLiteral(value) : (value as BoundValue);
  });
}
