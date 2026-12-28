import { Metric } from "@/components/metric";
import { PAGE_TITLE } from "@/components/page-header";
import type { Comparison, TrendsData } from "@/app/trends/data";
import { formatDate } from "@/components/jobs/model";
import { LEAD_MIN_AFTER, LEAD_MIN_BEFORE, percent, periodName } from "./model";
import styles from "./trends.module.css";

const times = (factor: number) => `${factor.toFixed(1)}×`;

/** The page opens with what changed from the complete years to the ads open today. */
export function Lead({
  lead,
  comparison,
  name,
  readOn,
}: {
  lead: TrendsData["lead"];
  comparison: Comparison | null;
  name: string;
  readOn: string | null;
}) {
  if (!lead || !comparison) {
    return (
      <header className="pt-8 pb-6 md:pt-12">
        <h1 className={PAGE_TITLE}>What Swedish IT job ads ask for</h1>
      </header>
    );
  }
  const { from, to } = comparison.before;
  const past = periodName(comparison.before);
  return (
    <header data-testid="lead" className={`${styles.board} items-end pt-8 pb-8 md:pt-12`}>
      <div className="md:pr-4">
        <h1 className={PAGE_TITLE}>{name} grew fastest in Swedish IT job ads</h1>
        <div className="mt-3 flex flex-wrap items-start gap-x-4 md:gap-x-6">
          <p className="text-ink-3">
            <span className="narrow block text-display font-bold">
              <Metric
                id="trend.period.share"
                params={{ skill: lead.slug, from, to }}
                value={lead.before}
                format={percent}
              />
            </span>
            <span className="block text-sm">of ads, {past}</span>
          </p>
          <span aria-hidden="true" className="narrow text-display font-bold text-ink-3">
            →
          </span>
          <p>
            <span className="narrow block text-display font-bold">
              <Metric
                id="trend.live.share"
                params={{ skill: lead.slug }}
                value={lead.today}
                format={percent}
              />
            </span>
            <span className="block text-sm font-semibold">of ads open today</span>
          </p>
        </div>
        <p className="mt-3 text-base text-pretty">
          <b>
            <Metric
              id="trend.growth.top"
              params={{ from, to }}
              value={lead.multiple}
              format={times}
            />
          </b>{" "}
          as large a share, more than any other skill in at least{" "}
          <span data-number-source="definition">{LEAD_MIN_BEFORE * 100}%</span> of ads then and{" "}
          <span data-number-source="definition">{LEAD_MIN_AFTER * 100}%</span> now.
        </p>
      </div>
      <div className="mt-2 max-w-prose text-sm text-ink-2 md:mt-0 md:pl-5">
        <p className="text-pretty">
          Then: ads published in {past}. Today: ads open at the last read
          {readOn && `, ${formatDate(readOn)}`}. An employer&apos;s repeated copies count once in
          both.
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
