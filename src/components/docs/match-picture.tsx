/**
 * The match rule in one picture: a live ad's skills as blocks, as wide as they weigh, the line at
 * 70%, and the sum written out. The bar is the ad page's.
 */
import Link from "next/link";
import type { JobRowSkill } from "@/components/jobs/model";
import { BarLabels, inBarOrder, SkillBar } from "@/components/jobs/skill-bar";
import { SkillLegend } from "@/components/jobs/skill-legend";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import { HALF_WEIGHTS, scoreAd, skillsShort } from "@/lib/match";
import type { LiveAd } from "@/server/live-ads";
import { Fixed } from "./values";

export function MatchPicture({
  ad,
  stack,
  percent,
  names,
}: {
  ad: LiveAd;
  stack: readonly string[];
  /** `job.match` of this ad and stack. */
  percent: number;
  names: ReadonlyMap<string, string>;
}) {
  const mine = new Set(stack);
  const { have, total, over } = scoreAd(ad.skills, mine);
  const skills: JobRowSkill[] = ad.skills.map((s) => ({
    ...s,
    name: names.get(s.slug) ?? s.slug,
  }));
  const ordered = inBarOrder(skills, mine);
  const held = ordered.filter((s) => mine.has(s.slug));
  const away = skillsShort(ad.skills, mine);
  const weight = (s: JobRowSkill) => (
    <Metric
      id="job.weight"
      params={{ id: ad.id, skill: s.slug }}
      value={HALF_WEIGHTS[s.requirement] / 2}
    />
  );
  return (
    <figure data-testid="match-picture">
      <figcaption className="split max-sm:block">
        <div className="short-side max-sm:pr-0">
          <p>
            <span data-number-source="ad title and company">
              <Link
                href={`/jobs/${encodeURIComponent(ad.id)}`}
                className="inline-block py-2 font-semibold underline underline-offset-4"
              >
                {ad.title}, {ad.company}
              </Link>
            </span>
          </p>
          <p data-sum className="wide text-xl font-bold">
            {held.length === 0 ? (
              <Fixed source="no skill held">0</Fixed>
            ) : (
              held.map((s, i) => (
                <span key={s.slug}>
                  {i > 0 && " + "}
                  {weight(s)}
                </span>
              ))
            )}{" "}
            of <Metric id="job.weight.total" params={{ id: ad.id }} value={total / 2} /> ={" "}
            <span className={over ? "text-over" : ""}>
              <Metric
                id="job.match"
                params={{ id: ad.id, skills: [...stack] }}
                value={percent}
                format={formatPercent}
              />
              :{" "}
              {over ? (
                "a match"
              ) : (
                <Fixed source="the ad's weights">
                  {away} {away === 1 ? "skill" : "skills"} away
                </Fixed>
              )}
            </span>
          </p>
        </div>
      </figcaption>
      <BarLabels skills={skills} mine={mine} total={total}>
        <div data-match data-bar-space className="pt-8 pb-11">
          <SkillBar skills={skills} mine={mine} have={have} total={total} over={over} />
        </div>
        <div className="split max-sm:block">
          <div className="short-side max-sm:pr-0">
            <div data-match>
              <SkillLegend skills={ordered} held={mine} over={over} numbered />
            </div>
            <p className="max-w-prose text-sm text-ink-2">
              One block per skill the ad names, filled if it is in the example stack (
              <span data-number-source="skill names">
                {stack.map((slug) => names.get(slug) ?? slug).join(", ")}
              </span>
              ). A required skill weighs <Weight of={4} />, an unmarked one <Weight of={3} />, a
              preferred one <Weight of={2} />. At <Fixed source="match rule">70%</Fixed> or more the
              ad is a match.
            </p>
          </div>
        </div>
      </BarLabels>
    </figure>
  );
}

function Weight({ of }: { of: number }) {
  return <Fixed source="SPEC.md, match weights">{of / 2}</Fixed>;
}
