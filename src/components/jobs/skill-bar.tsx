import type { JobRowSkill } from "./model";

const WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const;

/**
 * One ad's match, taken apart: a segment per skill, as wide as its weight,
 * the ones you have first. The filled part is the match, and it crosses the
 * page's rule exactly when the ad is over the line.
 */
export function SkillBar({
  skills,
  mine,
  have,
  total,
  over,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
  have: number;
  total: number;
  over: boolean;
}) {
  const ordered = [...skills].sort((a, b) => Number(mine.has(b.slug)) - Number(mine.has(a.slug)));
  return (
    <div aria-hidden="true" className="relative h-12">
      <div className="absolute inset-0 border-y border-edge" />
      <div
        className={`absolute inset-y-0 left-0 transition-[width,background-color] duration-(--duration-cross) ease-cross ${
          over ? "bg-over" : "bg-ink-2"
        }`}
        style={{ width: `${(100 * have) / total}%` }}
      />
      <div className="absolute inset-0 flex">
        {ordered.map((s) => (
          <div
            key={s.slug}
            className={`@container flex min-w-0 items-center border-r-2 ${
              mine.has(s.slug) ? "border-surface text-surface" : "border-edge text-ink-2"
            }`}
            style={{ width: `${(100 * WEIGHT[s.requirement]) / total}%` }}
          >
            <span className="relative z-10 hidden truncate px-2 text-xs font-semibold @min-[4rem]:block">
              {s.name}
            </span>
          </div>
        ))}
      </div>
      <div className="absolute -inset-y-2 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink" />
    </div>
  );
}
