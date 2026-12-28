import { Metric } from "@/components/metric";
import { PAGE_TITLE } from "@/components/page-header";
import type { Comparison, TrendsData } from "@/app/trends/data";
import { LEAD_MIN_AFTER, LEAD_MIN_BEFORE, monthName, percent } from "./model";
import styles from "./trends.module.css";

const times = (factor: number) => `${factor.toFixed(1)}×`;

/** The page opens with what the complete months show, and says how that was picked. */
export function Lead({
  lead,
  comparison,
  name,
}: {
  lead: TrendsData["lead"];
  comparison: Comparison | null;
  name: string;
}) {
  if (!lead || !comparison) {
    return (
      <header className="pt-8 pb-6 md:pt-12">
        <h1 className={PAGE_TITLE}>What Swedish IT job ads ask for</h1>
      </header>
    );
  }
  const { before, after } = comparison;
  const span = (p: Comparison["before"]) => `${monthName(p.from)} to ${monthName(p.to)}`;
  const share = (period: Comparison["before"], value: number) => (
    <Metric
      id="trend.period.share"
      params={{ skill: lead.slug, from: period.from, to: period.to }}
      value={value}
      format={percent}
    />
  );
  return (
    <header data-testid="lead" className={`${styles.board} items-end pt-8 pb-8 md:pt-12`}>
      <div className="md:pr-4">
        <h1 className={PAGE_TITLE}>{name} grew fastest in Swedish IT job ads</h1>
        <p className="narrow mt-3 flex flex-wrap items-baseline gap-x-3 text-display font-bold">
          <span className="text-ink-3">{share(before, lead.before)}</span>
          <span aria-hidden="true" className="text-ink-3">
            →
          </span>
          <span className="sr-only">to</span>
          <span>{share(after, lead.after)}</span>
        </p>
        <p className="mt-2 text-base text-pretty">
          of ads named it in {span(after)},{" "}
          <b>
            <Metric
              id="trend.growth.top"
              params={{
                from: before.from,
                to: before.to,
                sinceFrom: after.from,
                sinceTo: after.to,
              }}
              value={lead.multiple}
              format={times}
            />
          </b>{" "}
          its share in {span(before)}.
        </p>
      </div>
      <div className="mt-3 max-w-prose text-sm text-ink-2 md:mt-0 md:pl-5">
        <p className="text-pretty">
          Fastest means the largest multiple, among skills in at least{" "}
          <span data-number-source="definition">{LEAD_MIN_BEFORE * 100}%</span> of ads at first and{" "}
          <span data-number-source="definition">{LEAD_MIN_AFTER * 100}%</span> later. Only months
          with complete ad texts are compared.
        </p>
        <a
          href="#movers"
          className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4"
        >
          What else rose and fell
        </a>
      </div>
    </header>
  );
}
