import { formatPercent } from "@/lib/format";
import { REQUIREMENT_MARK, type JobRowSkill } from "./model";

export const WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const;

/** Held skills first, so that the filled part reaches towards the line. */
export function inBarOrder<S extends { slug: string }>(
  skills: readonly S[],
  mine: ReadonlySet<string>,
): S[] {
  return [...skills].sort((a, b) => Number(mine.has(b.slug)) - Number(mine.has(a.slug)));
}

/** How wide a segment has to be for a name of this length, at 8 px a letter. */
const nameWidth = (name: string) => 8 * name.length + 12;

/** The line's place on the bar, in the bar's weights. */
const LINE = 0.7;

/**
 * Where a segment's name stands, as shares of the segment: all of it, or the wider side of the
 * 70 % mark where the mark crosses it, so that the mark never runs through a word.
 */
export function nameRoom(start: number, weight: number, total: number): [number, number] {
  const at = (LINE * total - start) / weight;
  if (at <= 0 || at >= 1) return [0, 1];
  return at >= 0.5 ? [0, at] : [at, 1 - at];
}

/**
 * One ad's match as one bar: a segment per skill, as wide as its weight, the ones you have first
 * and filled, the others outlined. The filled part is the match, and it reaches past the 70 % mark
 * exactly when the ad is one. A name stands in a segment only where it fits whole; the list under
 * the bar, in the same order, names them all.
 */
export function SkillBar({
  skills,
  mine,
  total,
  over,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
  total: number;
  over: boolean;
}) {
  const ordered = inBarOrder(skills, mine);
  const starts = ordered.map((_, i) =>
    ordered.slice(0, i).reduce((w, s) => w + WEIGHT[s.requirement], 0),
  );
  return (
    <div aria-hidden="true" data-bar className="relative h-11">
      <div className="absolute inset-0 flex gap-0.5">
        {ordered.map((s, i) => {
          const held = mine.has(s.slug);
          const [from, share] = nameRoom(starts[i]!, WEIGHT[s.requirement], total);
          const fit = nameWidth(s.name);
          return (
            <div
              key={s.slug}
              data-block={held ? "held" : "missing"}
              className={`relative min-w-0 transition-colors duration-(--duration-cross) ease-cross ${
                held ? (over ? "bg-over" : "bg-ink-2") : "border-[1.5px] border-edge"
              }`}
              style={{ flex: `${WEIGHT[s.requirement]} 1 0%` }}
            >
              <span
                className="@container/part absolute inset-y-0 flex items-center justify-center"
                style={{ left: `${100 * from}%`, width: `${100 * share}%` }}
              >
                <style href={`fit-${fit}`} precedence="bar">
                  {`@container part (width >= ${fit}px){.fit-${fit}{display:block}}`}
                </style>
                <span
                  data-block-name
                  data-number-source="skill name"
                  className={`fit-${fit} hidden px-1 text-sm font-semibold whitespace-nowrap ${
                    held ? "text-surface" : "text-ink-2"
                  }`}
                >
                  {s.name}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <div data-rule className="absolute -inset-y-2 left-[70%] w-0.5 -translate-x-1/2 bg-ink">
        <span data-mark className="absolute inset-0" />
      </div>
      <span
        className="narrow absolute -top-7 left-[70%] -translate-x-1/2 px-1 text-sm font-bold text-ink"
        data-number-source="match rule"
      >
        {formatPercent(70)}
      </span>
    </div>
  );
}

/**
 * A skill of the bar, in the list under it: its segment's swatch, its name, what it weighs, and
 * what the ad says of it.
 */
export function SkillRow({
  skill,
  held,
  over,
  weight,
  action,
  children,
}: {
  skill: JobRowSkill;
  held: boolean;
  over: boolean;
  weight: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li data-skill-row={held ? "held" : "missing"} className="border-b border-hairline py-2">
      <div className="flex min-h-11 flex-wrap items-center gap-x-2.5">
        <span
          aria-hidden="true"
          data-swatch
          className={`h-3.5 w-3.5 shrink-0 ${
            held ? (over ? "bg-over" : "bg-ink-2") : "border-[1.5px] border-edge"
          }`}
        />
        <h3 className="min-w-0 font-semibold break-words" data-number-source="skill name">
          {skill.name}
        </h3>
        <span className="sr-only">{held ? "you have it" : "you lack it"}</span>
        {REQUIREMENT_MARK[skill.requirement] && (
          <span className="text-sm text-ink-2">{REQUIREMENT_MARK[skill.requirement]}</span>
        )}
        <span className="text-sm whitespace-nowrap text-ink-3">weight {weight}</span>
        {action}
      </div>
      {children}
    </li>
  );
}
