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

/**
 * One number. A number with parameters has no value to show here, so its row is only its name,
 * and such rows stand two abreast; opened, one takes the whole width for its SQL.
 */
function Entry({ metric }: { metric: Definition }) {
  const params = metric.params ? Object.keys(metric.params.shape) : [];
  const perQuery = params.length > 0;
  return (
    <li className="min-w-0 has-[details[open]]:col-span-full">
      <details className="group border-b border-hairline">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 py-1.5 [&::-webkit-details-marker]:hidden">
          <span
            className={`min-w-0 flex-1 wrap-break-word ${perQuery ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-baseline lg:gap-x-4"}`}
          >
            {/* a name may say a distance in figures, which is no measured number */}
            <span className="block font-medium" data-number-source="src/lib/metrics/registry.ts">
              {metric.label}
            </span>
            <code className="block text-xs text-ink-3">{metric.id}</code>
          </span>
          {!perQuery && (
            <span className="max-w-36 text-right text-sm wrap-break-word lg:w-56 lg:max-w-none">
              <Current metric={metric} />
            </span>
          )}
          <span aria-hidden="true" className="text-lg text-ink-3 group-open:rotate-45">
            +
          </span>
        </summary>
        <div className="space-y-3 pb-4">
          <p className="max-w-prose" data-number-source="src/lib/metrics/registry.ts">
            {metric.description}
          </p>
          {perQuery && (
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
      {GROUPS.map((group) => {
        const metrics = METRICS.filter((m) => group.match(m.id));
        const fixed = metrics.filter((m) => !m.params);
        const perQuery = metrics.filter((m) => m.params);
        return (
          <Sub key={group.title} title={group.title}>
            {fixed.length > 0 && (
              <ul className="border-t border-ink">
                {fixed.map((metric) => (
                  <Entry key={metric.id} metric={metric} />
                ))}
              </ul>
            )}
            {perQuery.length > 0 && (
              <>
                <h4 className="mt-4 border-b border-ink pb-1 text-sm text-ink-3">
                  Counted per query
                </h4>
                <ul className="lg:grid lg:grid-cols-2 lg:content-start lg:gap-x-12">
                  {perQuery.map((metric) => (
                    <Entry key={metric.id} metric={metric} />
                  ))}
                </ul>
              </>
            )}
          </Sub>
        );
      })}
    </>
  );
}
