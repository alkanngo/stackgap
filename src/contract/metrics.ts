import { z } from "zod";

export const metricDefinitionSchema = z.object({
  /** Used by `<Metric id>` and rendered as `data-metric`. */
  id: z.string().regex(/^[a-z0-9]+([.-][a-z0-9]+)*$/),
  label: z.string().min(1),
  /** The query as listed on /methods. */
  sql: z.string().min(1),
  description: z.string().min(1),
});
export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;
