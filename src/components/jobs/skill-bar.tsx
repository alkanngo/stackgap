import { formatPercent } from "@/lib/format";
import type { JobRowSkill } from "./model";

const WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const;

/** Held skills first, so that the filled part reaches towards the line. */
export function inBarOrder<S extends { slug: string }>(
  skills: readonly S[],
  mine: ReadonlySet<string>,
): S[] {
  return [...skills].sort((a, b) => Number(mine.has(b.slug)) - Number(mine.has(a.slug)));
}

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
  compact = false,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
  have: number;
  total: number;
  over: boolean;
  /** A list row's version: thin, no label on the line. */
  compact?: boolean;
}) {
  const ordered = inBarOrder(skills, mine);
  return (
    <div aria-hidden="true" data-bar className={`relative ${compact ? "h-1.5" : "h-12"}`}>
      {!compact && <div className="absolute inset-0 border-y border-edge" />}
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
            data-block={mine.has(s.slug) ? "held" : "missing"}
            // In a row the missing blocks are outlined and parted by a clear gap, so that they
            // read as blocks and not as a rule.
            className={`flex min-w-0 items-center ${
              compact
                ? "border-surface border-r-2 last:border-r-0"
                : `border-r-2 ${mine.has(s.slug) ? "border-surface" : "border-edge"}`
            }`}
            style={{ width: `${(100 * WEIGHT[s.requirement]) / total}%` }}
          >
            {compact && !mine.has(s.slug) && <span className="size-full border border-edge" />}
          </div>
        ))}
      </div>
      <div
        data-rule
        className={`absolute left-[70%] w-[1.5px] -translate-x-1/2 bg-ink ${
          // In a row the line passes through a clear gap in the bar.
          compact ? "-inset-y-1 shadow-[0_0_0_3px_var(--surface)]" : "-inset-y-2"
        }`}
      />
      {!compact && (
        <span
          className="narrow absolute -top-7 left-[70%] -translate-x-1/2 bg-surface px-1 text-xs font-bold text-ink"
          data-number-source="match rule"
        >
          {formatPercent(70)}
        </span>
      )}
    </div>
  );
}
