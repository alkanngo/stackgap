import { z } from "zod";

export const metricDefinitionSchema = z.object({
  /** Used by `<Metric id>` and rendered as `data-metric`. */
  id: z.string().regex(/^[a-z0-9]+([.-][a-z0-9]+)*$/),
  label: z.string().min(1),
  /** The query as listed on /methods. */
  sql: z.string().min(1),
  description: z.string().min(1),
  /**
   * For a number that depends on something: a zod object whose keys, in order, are bound to
   * `$1`, `$2`, ... of `sql`. Rendered as
   * `data-metric="id" data-metric-params='{"skill":"react"}' data-value="123"`.
   */
  params: z.custom<z.ZodObject>((value) => value instanceof z.ZodObject).optional(),
});
export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;
