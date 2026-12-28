import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getSql } from "@/db/client";
import { bindParams, type MetricParams } from "./bind";
import { METRICS, type Metric } from "./registry";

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
    // Spelled out: the build traces exactly this file, not the whole project (QUALITY_FILE).
    text = await readFile(join(process.cwd(), "data/quality/extraction.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const value = (JSON.parse(text) as Record<string, unknown>)[key];
  return typeof value === "number" || typeof value === "string" ? value : null;
}

export async function runMetric(id: string, params?: MetricParams): Promise<MetricValue> {
  const metric = getMetric(id);
  const values = bindParams(metric, params);
  if (metric.kind === "file") return fromFile(metric.key);
  const [row] = await getSql().unsafe<{ value: MetricValue }[]>(metric.sql, values);
  return row?.value ?? null;
}

/** Several metrics without parameters at once. */
export async function runMetrics<const Id extends string>(
  ids: readonly Id[],
): Promise<Record<Id, MetricValue>> {
  const entries = await Promise.all(ids.map(async (id) => [id, await runMetric(id)] as const));
  return Object.fromEntries(entries) as Record<Id, MetricValue>;
}
