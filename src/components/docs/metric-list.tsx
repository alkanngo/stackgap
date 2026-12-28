/** Every number's query, straight from the registry that the pages use. */
import { METRICS, type Metric } from "@/lib/metrics/registry";
import { runMetric } from "@/lib/metrics/run";
import { Code, Disclosure, Sub } from "./layout";
import { formatInstant, QueryValue } from "./values";

const GROUPS: readonly { title: string; match: (id: string) => boolean }[] = [
  { title: "Live ads and sources", match: (id) => /^(ads|companies|boards|ingest)\./.test(id) },
  { title: "Skills and your match", match: (id) => /^(skills|skill|stack|job|jobs)\./.test(id) },
  { title: "Trends", match: (id) => id.startsWith("trend") },
  { title: "Frozen reports", match: (id) => id.startsWith("report.") },
  { title: "Accuracy", match: (id) => id.startsWith("quality.") },
];

async function Current({ metric }: { metric: Metric }) {
  if (metric.params || metric.kind === "file") return null;
  const value = await runMetric(metric.id);
  if (value === null) return <p>No value yet.</p>;
  return (
    <p>
      Now:{" "}
      <QueryValue
        id={metric.id}
        value={value}
        format={typeof value === "string" ? (v) => formatInstant(String(v)) : undefined}
      />
    </p>
  );
}

function Entry({ metric }: { metric: Metric }) {
  const params = metric.params ? Object.keys(metric.params.shape) : [];
  return (
    <li>
      <Disclosure
        summary={
          <>
            <span className="block font-medium">{metric.label}</span>
            <code className="block text-xs text-ink-3">{metric.id}</code>
          </>
        }
      >
        <p data-number-source="src/lib/metrics/registry.ts">{metric.description}</p>
        <Current metric={metric} />
        {params.length > 0 && (
          <p className="text-sm text-ink-2">
            Parameters: <code>{params.map((p, i) => `$${i + 1} = ${p}`).join(", ")}</code>
          </p>
        )}
        <Code label={`SQL for ${metric.label}`}>{metric.sql}</Code>
      </Disclosure>
    </li>
  );
}

export function MetricList() {
  return (
    <>
      {GROUPS.map((group) => (
        <Sub key={group.title} title={group.title}>
          <ul>
            {METRICS.filter((m) => group.match(m.id)).map((metric) => (
              <Entry key={metric.id} metric={metric} />
            ))}
          </ul>
        </Sub>
      ))}
    </>
  );
}
