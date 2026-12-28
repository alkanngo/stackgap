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

const LINE = 70;

/** How wide a block has to be for a name of this length, at 8 px a letter. */
function fits(name: string) {
  if (name.length <= 6) return { px: 64, show: "@min-[4rem]:block", hide: "@min-[4rem]:hidden" };
  if (name.length <= 12) return { px: 112, show: "@min-[7rem]:block", hide: "@min-[7rem]:hidden" };
  if (name.length <= 20)
    return { px: 176, show: "@min-[11rem]:block", hide: "@min-[11rem]:hidden" };
  return { px: 256, show: "@min-[16rem]:block", hide: "@min-[16rem]:hidden" };
}

/** The share of the bar that a block's label may use: all of it, or the wider side of the line. */
const labelRoom = (start: number, end: number) =>
  start < LINE && end > LINE ? Math.max(LINE - start, end - LINE) : end - start;

/** True when every block has room for its name in a bar of `width` px, so no number shows. */
export function allNamed(
  skills: readonly JobRowSkill[],
  mine: ReadonlySet<string>,
  total: number,
  width: number,
) {
  let at = 0;
  return inBarOrder(skills, mine).every((s) => {
    const start = (100 * at) / total;
    at += WEIGHT[s.requirement];
    return (labelRoom(start, (100 * at) / total) / 100) * width >= fits(s.name).px;
  });
}

/**
 * A block's name where it fits, its number under it where it does not; the legend carries both.
 * The line never crosses either: a block it passes through is labelled on its wider side only.
 */
function BlockLabel({
  number,
  name,
  held,
  start,
  end,
}: {
  number: number;
  name: string;
  held: boolean;
  start: number;
  end: number;
}) {
  const through = start < LINE && end > LINE;
  const leftSide = LINE - start >= end - LINE;
  const cut = `${(100 * (LINE - start)) / (end - start)}%`;
  const box = !through
    ? { left: 0, right: 0 }
    : leftSide
      ? { left: 0, width: cut }
      : { left: cut, right: 0 };
  // Close to the line, the number leans away from it.
  const lean =
    (through && leftSide) || (end <= LINE && end > LINE - 3)
      ? "right-0.5"
      : through || (start >= LINE && start < LINE + 3)
        ? "left-0.5"
        : "left-1/2 -translate-x-1/2";
  const { show, hide } = fits(name);
  return (
    <span className="@container absolute inset-y-0 flex items-center justify-center" style={box}>
      <span
        data-block-name
        className={`relative z-10 hidden px-1 text-xs font-semibold whitespace-nowrap ${show} ${
          held ? "text-surface" : "text-ink-2"
        }`}
      >
        {name}
      </span>
      <span
        data-block-number
        data-number-source="block number"
        // Below the line's end, in two rows, so that narrow blocks do not collide.
        className={`narrow absolute top-full text-xs leading-none font-semibold text-ink ${
          number % 2 ? "mt-2.5" : "mt-6"
        } ${lean} ${hide}`}
      >
        {number}
      </span>
    </span>
  );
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
  const before = (i: number) => ordered.slice(0, i).reduce((w, s) => w + WEIGHT[s.requirement], 0);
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
        {ordered.map((s, i) => (
          <div
            key={s.slug}
            data-block={mine.has(s.slug) ? "held" : "missing"}
            // In a row the missing blocks are outlined and parted by a clear gap, so that they
            // read as blocks and not as a rule.
            className={`relative flex min-w-0 items-center ${
              compact
                ? "border-surface border-r-2 last:border-r-0"
                : `border-r-2 ${mine.has(s.slug) ? "border-surface" : "border-edge"}`
            }`}
            style={{ width: `${(100 * WEIGHT[s.requirement]) / total}%` }}
          >
            {compact ? (
              !mine.has(s.slug) && <span className="size-full border border-edge" />
            ) : (
              <BlockLabel
                number={i + 1}
                name={s.name}
                held={mine.has(s.slug)}
                start={(100 * before(i)) / total}
                end={(100 * before(i + 1)) / total}
              />
            )}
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
