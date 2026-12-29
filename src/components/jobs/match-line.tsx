import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { namesFew } from "@/lib/match";
import { matchOf, type JobRowSkill } from "./model";
import { SkillBar } from "./skill-bar";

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
        {over ? " match, over the line, " : " match, short of the line, "}
      </span>
      <span
        className="text-sm font-semibold whitespace-nowrap text-ink-2"
        data-number-source="this ad's skills"
      >
        {held} of {skills.length} skills
        {namesFew(skills.length) && <span className="font-normal text-ink-3"> · names few</span>}
      </span>
    </p>
  );
}

/**
 * The ad's bar taken apart, across the whole content width, so that its 70 % is the page's rule.
 * It shows what is missing: a full match has none.
 */
export function MatchBar({
  mine,
  skills,
}: {
  mine: ReadonlySet<string>;
  skills: readonly JobRowSkill[];
}) {
  const { percent, over, have, total } = matchOf(skills, mine);
  if (percent === null || percent === 100) return null;
  return (
    <div data-match className="py-1">
      <SkillBar skills={skills} mine={mine} have={have} total={total} over={over} compact />
    </div>
  );
}
