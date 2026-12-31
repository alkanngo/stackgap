/**
 * The match rule in one picture: a live ad's skills as blocks, as wide as they weigh, the line at
 * 70%, and the sum written out. The bar is the ad page's.
 */
import { RegionLink as Link } from "@/components/region-link";
import type { JobRowSkill } from "@/components/jobs/model";
import { inBarOrder, SkillBar, SkillRow } from "@/components/jobs/skill-bar";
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
  language,
  quotes,
}: {
  ad: LiveAd;
  stack: readonly string[];
  /** `job.match` of this ad and stack. */
  percent: number;
  names: ReadonlyMap<string, string>;
  language: string | null;
  quotes: ReadonlyMap<string, string>;
}) {
  const mine = new Set(stack);
  const { total, over } = scoreAd(ad.skills, mine);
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
          <p className="text-sm text-ink-3">
            A live ad written in English, with four to seven skills and as many of the three kinds
            of requirement as such an ad shows.
          </p>
          <p data-sum className="wide mt-6 text-xl font-bold">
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
      <div data-match className="pt-8 pb-4">
        <SkillBar skills={skills} mine={mine} over={over} />
      </div>
      <div className="split max-sm:block">
        <div className="short-side max-sm:pr-0">
          <ul data-match className="border-t border-ink">
            {ordered.map((s) => (
              <SkillRow
                key={s.slug}
                skill={s}
                held={mine.has(s.slug)}
                over={over}
                weight={weight(s)}
              >
                <blockquote lang={language ?? undefined} className="text-sm break-words text-ink-2">
                  {quotes.get(s.slug)}
                </blockquote>
              </SkillRow>
            ))}
          </ul>
          <p className="max-w-prose pt-3 text-sm text-ink-2">
            One segment per skill the ad names, filled if it is in the example stack (
            <span data-number-source="skill names">
              {stack.map((slug) => names.get(slug) ?? slug).join(", ")}
            </span>
            ). A must-have weighs <Weight of={4} />, a skill not marked <Weight of={3} />, a nice to
            have <Weight of={2} />. At <Fixed source="match rule">70%</Fixed> or more the ad is a
            match.
          </p>
        </div>
      </div>
    </figure>
  );
}

function Weight({ of }: { of: number }) {
  return <Fixed source="SPEC.md, match weights">{of / 2}</Fixed>;
}
