import { DataTable } from "@/components/data-table";
import { formatPercent } from "@/lib/format";
import { Metric } from "@/components/metric";
import type { Region } from "@/contract/core";
import type { FieldSummary } from "@/field/summary";

type Row = { key: string; label: string; value: React.ReactNode };

const derived = (value: number) => (
  <span data-number-source="/api/field">{value.toLocaleString("en-GB")}</span>
);

/** The field as text: every group of dots, and the same ads by ten-point match step. */
export function FieldTable({
  summary,
  example,
  at,
}: {
  summary: FieldSummary;
  example: boolean;
  /** The region the counts are of, as a metric's parameters. */
  at?: { region?: Region };
}) {
  const skills = summary.owned;
  const groups: Row[] = [
    {
      key: "over",
      label: example ? "Ads that match" : "Ads you match",
      value: <Metric id="stack.over" params={{ skills, ...at }} value={summary.over} />,
    },
    {
      key: "short",
      label: "Short of the 70% line",
      value: <Metric id="stack.short" params={{ skills, ...at }} value={summary.short} />,
    },
    ...summary.rows.map((row) => ({
      key: row.slug,
      label: `Short, and over the 70% line if you add ${row.name}`,
      value: (
        <Metric id="stack.moved" params={{ skills, skill: row.slug, ...at }} value={row.moved} />
      ),
    })),
    { key: "one", label: "1 skill away", value: derived(summary.rest.one) },
    { key: "two", label: "2 skills away", value: derived(summary.rest.two) },
    { key: "more", label: "3 or more away", value: derived(summary.rest.more) },
    {
      key: "none",
      label: "No score: fewer than 2 skills",
      value: <Metric id="ads.unscored" params={at} value={summary.unscored} />,
    },
    {
      key: "all",
      label: "All live ads",
      value: <Metric id="ads.live" params={at} value={summary.live} />,
    },
  ];
  const steps: Row[] = summary.steps.map((value, step) => ({
    key: `s${step}`,
    label: `${step * 10} to ${formatPercent(step === 9 ? 100 : step * 10 + 9)}${step >= 7 ? ", over the 70% line" : ""}`,
    value: derived(value),
  }));
  const table = (caption: string, first: string, rows: Row[]) => (
    <DataTable
      caption={caption}
      rowKey={(r) => r.key}
      rows={rows}
      columns={[
        {
          key: "label",
          header: first,
          cell: (r) => <span data-number-source="definition">{r.label}</span>,
        },
        { key: "ads", header: "Ads", numeric: true, cell: (r) => r.value },
      ]}
    />
  );
  return (
    <div className="space-y-8">
      {table("The groups of dots", "Group", groups)}
      {table("Scored ads by how much of them you match", "Match", steps)}
    </div>
  );
}
