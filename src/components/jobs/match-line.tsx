import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { FEW_WORDS, namesFew } from "@/lib/match";
import { matchOf, type JobRowSkill } from "./model";
import { LineName } from "./line-words";

/**
 * A row's figure, in a fixed place past the line so that a list can be scanned top to bottom:
 * the match and, right after it, how many skills it rests on, which the order goes by first.
 */
export function MatchFigure({
  id,
  mine,
  skills,
}: {
  id: string;
  mine: ReadonlySet<string>;
  skills: readonly JobRowSkill[];
}) {
  const { percent, over } = matchOf(skills, mine);
  // A tablet's column past the line has no room for both beside Save: there the count goes under.
  const layout = "flex flex-wrap items-baseline gap-x-2 sm:max-lg:flex-col";
  if (percent === null) {
    return (
      <p
        data-match
        data-figure
        className={`text-sm text-ink-3 sm:min-h-11 sm:content-center ${layout}`}
      >
        <span className="font-semibold text-ink-2">No score</span>
        <span>fewer than 2 skills</span>
      </p>
    );
  }
  const held = skills.filter((s) => mine.has(s.slug)).length;
  return (
    <p
      data-match
      data-figure
      className={`sm:min-h-11 sm:content-center ${layout} ${over ? "text-over" : "text-ink-2"}`}
    >
      <Metric
        id="job.match"
        params={{ id, skills: [...mine].sort() }}
        value={percent}
        format={formatPercent}
        // One width for every percentage, so that the counts line up too.
        className="narrow min-w-[4ch] text-lg leading-none font-bold sm:text-xl"
      />
      <span className="sr-only">
        {" match, "}
        {over ? "you match this ad" : <LineName />}
        {", "}
      </span>
      <span
        className="text-sm font-semibold whitespace-nowrap text-ink-2"
        data-number-source="this ad's skills"
      >
        {held} of {skills.length} skills
      </span>
      {namesFew(skills.length) && (
        <span className="text-xs text-ink-3" data-number-source="this ad's skills">
          <span className="sr-only">, </span>
          {FEW_WORDS}
        </span>
      )}
    </p>
  );
}
