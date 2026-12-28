/**
 * One ad drawn across the full content width, so that 70 % of the bar is the line of the page.
 * Each segment is one skill, as wide as its weight; filled ones are held.
 */
import { SkillLegend } from "@/components/jobs/skill-legend";
import { HALF_WEIGHTS, scoreAd } from "@/lib/match";
import type { LiveAd } from "@/server/live-ads";
import { barOrder } from "./worked-example";

export function MatchLine({
  skills,
  held,
  names,
  caption,
}: {
  skills: LiveAd["skills"];
  held: ReadonlySet<string>;
  names: ReadonlyMap<string, string>;
  caption: React.ReactNode;
}) {
  const { over } = scoreAd(skills, held);
  const filled = over ? "border-surface bg-over" : "border-surface bg-ink-2";
  const ordered = barOrder(skills, held);
  return (
    <figure className="mt-8">
      <figcaption className="mb-1 w-[68%] text-sm">{caption}</figcaption>
      {/* The list below the figures says the same in text. */}
      <div className="relative py-2" aria-hidden="true">
        <div className="flex h-12 w-full">
          {ordered.map((s) => (
            <div
              key={s.slug}
              style={{ flexGrow: HALF_WEIGHTS[s.requirement], flexBasis: 0 }}
              className={`border ${held.has(s.slug) ? filled : "border-dashed border-edge"}`}
            />
          ))}
        </div>
        <div className="absolute inset-y-0 left-[calc(70%-0.75px)] w-[1.5px] bg-ink" />
      </div>
      <div className="w-[68%]">
        <SkillLegend
          skills={ordered.map((s) => ({ ...s, name: names.get(s.slug) ?? s.slug }))}
          held={held}
          over={over}
        />
      </div>
    </figure>
  );
}
