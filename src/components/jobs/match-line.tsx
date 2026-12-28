import { ParamMetric } from "./metric";

/**
 * A row's match, drawn across the whole content width, so that its 70 % is the
 * page's rule. The number rides inside the tip of the bar: left of the rule
 * when short, past it when over.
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
      <p data-match className="flex h-6 items-center text-xs text-ink-3">
        No score: fewer than 2 skills
      </p>
    );
  }
  // Below this the number does not fit inside the bar and sits after it.
  const inside = percent >= 16;
  const number = (
    <span className="narrow text-base leading-none font-bold whitespace-nowrap">
      <ParamMetric
        id="job.match"
        params={{ id, skills: mine }}
        value={percent}
        format={(v) => `${v}%`}
      />
      <span className="sr-only">
        {over ? " match, over the line" : " match, short of the line"}
      </span>
    </span>
  );
  return (
    <div data-match className="relative h-6">
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-hairline" />
      <div
        className={`absolute inset-y-0 left-0 flex items-center justify-end transition-[width,background-color] duration-(--duration-cross) ease-cross ${
          over ? "bg-over text-surface" : "bg-hairline text-ink"
        } ${inside ? "pr-1.5" : ""}`}
        style={{ width: `${percent}%` }}
      >
        {inside && number}
      </div>
      {!inside && (
        <div
          className="absolute inset-y-0 flex items-center pl-1.5"
          style={{ left: `${percent}%` }}
        >
          {number}
        </div>
      )}
      {/* The rule runs on through the bar: crossing it, not covering it. */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink"
      />
    </div>
  );
}
