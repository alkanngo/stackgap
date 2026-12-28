import { DataTable } from "@/components/data-table";
import { Metric } from "@/components/metric";
import { stepCounts, zoneCounts, type FieldModel } from "@/field/model";

type Row = { key: string; label: string; metric: string; value: number };

/** The field as text: the same ads, counted by ten-point match step. */
export function FieldTable({ model }: { model: FieldModel }) {
  const { over, short, unscored } = zoneCounts(model);
  const rows: Row[] = [
    ...stepCounts(model).map((value, step) => ({
      key: `s${step}`,
      label: `${step * 10} to ${step === 9 ? 100 : step * 10 + 9} % match${step >= 7 ? " (over the line)" : ""}`,
      metric: `field.step-${step}`,
      value,
    })),
    { key: "short", label: "All short of the line", metric: "field.short", value: short },
    { key: "over", label: "All over the line", metric: "field.over", value: over },
    {
      key: "none",
      label: "No score (fewer than 2 skills)",
      metric: "field.unscored",
      value: unscored,
    },
    { key: "all", label: "All live ads", metric: "field.live", value: model.n },
  ];
  return (
    <DataTable
      caption="Live ads by how much of them you match"
      rowKey={(r) => r.key}
      rows={rows}
      columns={[
        { key: "label", header: "Match", cell: (r) => r.label },
        {
          key: "ads",
          header: "Ads",
          numeric: true,
          cell: (r) => <Metric id={r.metric} value={r.value} />,
        },
      ]}
    />
  );
}
