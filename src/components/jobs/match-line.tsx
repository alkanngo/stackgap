import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { matchOf, type JobRowSkill } from "./model";
import { SkillBar } from "./skill-bar";

/**
 * A row's figure, in a fixed place past the line so that a list can be scanned top to bottom:
 * the match, and how many skills it rests on. A phone row has no right column, so there the
 * count sits at the left end and the figure at the right, on either side of the line.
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
  const layout =
    "max-sm:flex max-sm:w-full max-sm:flex-row-reverse max-sm:items-baseline max-sm:justify-between";
  if (percent === null) {
    return (
      <p data-match data-figure className={`text-xs text-ink-3 ${layout} max-sm:flex-row!`}>
        <span className="block font-semibold text-ink-2">No score</span>
        <span className="block">fewer than 2 skills</span>
      </p>
    );
  }
  const held = skills.filter((s) => mine.has(s.slug)).length;
  return (
    <p data-match data-figure className={`${layout} ${over ? "text-over" : "text-ink-2"}`}>
      <Metric
        id="job.match"
        params={{ id, skills: [...mine].sort() }}
        value={percent}
        format={formatPercent}
        className="narrow block text-lg leading-none font-bold sm:text-xl"
      />
      <span className="sr-only">
        {over ? " match, over the line, " : " match, short of the line, "}
      </span>
      <span
        className="narrow block text-xs whitespace-nowrap text-ink-3 sm:mt-0.5"
        data-number-source="this ad's skills"
      >
        {held} of {skills.length} skills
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
