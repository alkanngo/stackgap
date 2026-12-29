import type { ReactNode } from "react";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { matchOf, type JobRowSkill } from "./model";
import { LineName } from "./line-words";

/**
 * A row's score: the match, how many skills it rests on, and the bar. From `md` it is a column of
 * its own, the bar under the figures, so that the 70 % ticks of the rows stand above each other; on
 * a phone the bar runs between the two figures.
 */
export function MatchFigure({
  id,
  mine,
  skills,
  bar,
  every = false,
}: {
  id: string;
  mine: ReadonlySet<string>;
  skills: readonly JobRowSkill[];
  bar?: ReactNode;
  /** Every skill is yours and the list's head says so: the count alone, strong. */
  every?: boolean;
}) {
  const { percent, over } = matchOf(skills, mine);
  const layout = "flex flex-wrap items-center gap-x-2 md:items-baseline";
  if (percent === null) {
    return (
      <div data-match data-figure className={`text-sm text-ink-3 ${layout}`}>
        <span className="font-semibold text-ink-2">No score</span>
        <span>fewer than 2 skills</span>
      </div>
    );
  }
  const held = skills.filter((s) => mine.has(s.slug)).length;
  if (every) {
    return (
      <div data-match data-figure className="text-over">
        <Metric
          id="job.match"
          params={{ id, skills: [...mine].sort() }}
          value={percent}
          format={formatPercent}
          className="sr-only"
        />
        <span className="sr-only"> match, you match this ad, </span>
        <span
          className="text-base font-bold whitespace-nowrap"
          data-number-source="this ad's skills"
        >
          {held} of {skills.length} skills
        </span>
      </div>
    );
  }
  return (
    <div data-match data-figure className={`${layout} ${over ? "text-over" : "text-ink-2"}`}>
      {/* Nothing matched is said by the count, quietly; the figure is only read out. */}
      {percent === 0 && (
        <span aria-hidden="true" className="order-1 min-w-[4ch] text-lg sm:text-xl md:hidden" />
      )}
      <Metric
        id="job.match"
        params={{ id, skills: [...mine].sort() }}
        value={percent}
        format={formatPercent}
        // One width for every percentage, so that what follows starts at one place.
        className={
          percent === 0
            ? "sr-only"
            : "narrow order-1 min-w-[4ch] text-lg leading-none font-bold sm:text-xl"
        }
      />
      <span className="sr-only">
        {" match, "}
        {over ? "you match this ad" : <LineName />}
        {", "}
      </span>
      <span
        // On a phone one width, so that every bar ends at one place.
        className={`order-3 text-sm whitespace-nowrap max-md:w-[6.75rem] max-md:text-right md:order-2 ${
          percent === 0 ? "text-ink-3" : "font-semibold text-ink-2"
        }`}
        data-number-source="this ad's skills"
      >
        {held} of {skills.length} skills
      </span>
      <div className="order-2 min-w-0 flex-1 md:order-4 md:basis-full">{bar}</div>
    </div>
  );
}
