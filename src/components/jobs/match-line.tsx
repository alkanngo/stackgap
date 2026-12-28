import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { matchOf, type JobRowSkill } from "./model";
import { SkillBar } from "./skill-bar";

/**
 * A row's match: the figure, how many skills it rests on, and the ad's bar taken apart. The bar
 * spans the whole content width, so that its 70 % is the page's rule. The figure stands at the
 * tip of the filled part.
 */
export function MatchLine({
  id,
  mine,
  skills,
}: {
  id: string;
  mine: ReadonlySet<string>;
  skills: readonly JobRowSkill[];
}) {
  const { percent, over, have, total } = matchOf(skills, mine);
  if (percent === null) {
    return (
      <p data-match className="flex h-5 items-center text-xs text-ink-3">
        No score: fewer than 2 skills
      </p>
    );
  }
  const held = skills.filter((s) => mine.has(s.slug)).length;
  // The figure ends at the tip where there is room left of it, and starts there otherwise.
  const ends = percent >= 45;
  return (
    <div data-match>
      <div className="relative h-6">
        <p
          className={`narrow absolute bottom-1.5 text-xs leading-none whitespace-nowrap sm:text-sm ${
            over ? "text-over" : "text-ink-2"
          } ${ends ? "-translate-x-full" : ""}`}
          style={{ left: `${percent}%` }}
        >
          <Metric
            id="job.match"
            params={{ id, skills: [...mine].sort() }}
            value={percent}
            format={formatPercent}
            className="font-bold"
          />
          <span className="sr-only">
            {over ? " match, over the line" : " match, short of the line"},
          </span>
          <span className="text-ink-3" data-number-source="this ad's skills">
            {" "}
            · {held} of {skills.length} skills
          </span>
        </p>
      </div>
      <SkillBar skills={skills} mine={mine} have={have} total={total} over={over} compact />
    </div>
  );
}
