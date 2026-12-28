/** Every number's query, straight from the registry that the pages use. */
import { METRICS, type Metric as Definition } from "@/lib/metrics/registry";
import { runMetric } from "@/lib/metrics/run";
import { Code, Sub } from "./layout";
import { Metric } from "@/components/metric";
import { formatInstant } from "./values";

const GROUPS: readonly { title: string; match: (id: string) => boolean }[] = [
  { title: "Live ads and sources", match: (id) => /^(ads|companies|boards|ingest)\./.test(id) },
  { title: "Skills and your match", match: (id) => /^(skills|skill|stack|job|jobs)\./.test(id) },
  { title: "Trends", match: (id) => id.startsWith("trend") },
  { title: "Frozen reports", match: (id) => id.startsWith("report.") },
  { title: "Accuracy", match: (id) => id.startsWith("quality.") },
];

/** The value today, or why there is not one figure to show. */
async function Current({ metric }: { metric: Definition }) {
  if (metric.params) return <span className="text-ink-3">per query</span>;
  if (metric.kind === "file") return <span className="text-ink-3">see Accuracy</span>;
  const value = await runMetric(metric.id);
  if (value === null) return <span className="text-ink-3">No value yet</span>;
  return (
    <Metric
      id={metric.id}
      value={value}
      format={typeof value === "string" ? (v) => formatInstant(String(v)) : undefined}
      className="font-semibold"
    />
  );
}

/** A row across the line: which number it is short of it, its value past it. */
function Entry({ metric }: { metric: Definition }) {
  const params = metric.params ? Object.keys(metric.params.shape) : [];
  return (
    <li>
      <details className="group border-b border-hairline">
        <summary className="split min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span className="short-side flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 wrap-break-word">
              <span className="block font-medium">{metric.label}</span>
              <code className="block text-xs text-ink-3">{metric.id}</code>
            </span>
            <span aria-hidden="true" className="text-lg text-ink-3 group-open:rotate-45">
              +
            </span>
          </span>
          <span className="over-side py-2 text-sm wrap-break-word max-md:border-l-[1.5px] max-md:border-ink">
            <Current metric={metric} />
          </span>
        </summary>
        <div className="space-y-3 pb-4 md:w-[70%] md:pr-6">
          <p data-number-source="src/lib/metrics/registry.ts">{metric.description}</p>
          {params.length > 0 && (
            <p className="text-sm text-ink-2">
              Parameters: <code>{params.map((p, i) => `$${i + 1} = ${p}`).join(", ")}</code>
            </p>
          )}
          <Code label={`SQL for ${metric.label}`}>{metric.sql}</Code>
        </div>
      </details>
    </li>
  );
}

export function MetricList() {
  return (
    <>
      {GROUPS.map((group) => (
        <Sub key={group.title} title={group.title}>
          <ul className="border-t border-ink">
            {METRICS.filter((m) => group.match(m.id)).map((metric) => (
              <Entry key={metric.id} metric={metric} />
            ))}
          </ul>
        </Sub>
      ))}
    </>
  );
}
