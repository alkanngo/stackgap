import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getSql } from "@/db/client";
import { METRICS, QUALITY_FILE, type Metric } from "./registry";

/** Null when there is nothing to show (no ingest yet, no evaluation file): never a made-up value. */
export type MetricValue = number | string | null;

export function getMetric(id: string): Metric {
  const metric = METRICS.find((m) => m.id === id);
  if (!metric) throw new Error(`Unknown metric: ${id}`);
  return metric;
}

async function fromFile(key: string): Promise<MetricValue> {
  let text: string;
  try {
    text = await readFile(join(process.cwd(), QUALITY_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const value = (JSON.parse(text) as Record<string, unknown>)[key];
  return typeof value === "number" || typeof value === "string" ? value : null;
}

export async function runMetric(id: string): Promise<MetricValue> {
  const metric = getMetric(id);
  if (metric.kind === "file") return fromFile(metric.key);
  const [row] = await getSql().unsafe<{ value: MetricValue }[]>(metric.sql);
  return row?.value ?? null;
}

export async function runMetrics<const Id extends string>(
  ids: readonly Id[],
): Promise<Record<Id, MetricValue>> {
  const entries = await Promise.all(ids.map(async (id) => [id, await runMetric(id)] as const));
  return Object.fromEntries(entries) as Record<Id, MetricValue>;
}
