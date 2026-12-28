import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";

/**
 * A row's match, drawn across the whole content width, so that its 70 % is the
 * page's rule. The number stands on the tip of the bar: left of the rule when
 * short, past it when over.
 */
export function MatchLine({
  id,
  mine,
  percent,
  over,
}: {
  id: string;
  mine: readonly string[];
  percent: number | null;
  over: boolean;
}) {
  if (percent === null) {
    return (
      <p data-match className="flex h-5 items-center text-xs text-ink-3">
        No score: fewer than 2 skills
      </p>
    );
  }
  // Near the left edge the number cannot end at the tip and starts there instead.
  const ends = percent >= 12;
  return (
    <div data-match className="relative h-6">
      <div
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-1.5 transition-[width,background-color] duration-(--duration-cross) ease-cross ${
          over ? "bg-over" : "bg-dot-short"
        }`}
        style={{ width: `${percent}%` }}
      />
      {/* The rule runs on through the bar: crossing it, not covering it. */}
      <div
        aria-hidden="true"
        className="absolute bottom-0 left-[70%] h-1.5 w-[1.5px] -translate-x-1/2 bg-ink"
      />
      <span
        className={`narrow absolute bottom-2 text-sm leading-none font-bold whitespace-nowrap ${
          over ? "text-over" : "text-ink-2"
        } ${ends ? "-translate-x-full" : ""}`}
        style={{ left: `${percent}%` }}
      >
        <Metric
          id="job.match"
          params={{ id, skills: mine }}
          value={percent}
          format={formatPercent}
        />
        <span className="sr-only">
          {over ? " match, over the line" : " match, short of the line"}
        </span>
      </span>
    </div>
  );
}
