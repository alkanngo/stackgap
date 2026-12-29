import { formatPercent } from "@/lib/format";
import { skillLabel, type JobRowSkill } from "./model";

export const WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const;

/** Held skills first, so that the filled part reaches towards the line. */
export function inBarOrder<S extends { slug: string }>(
  skills: readonly S[],
  mine: ReadonlySet<string>,
): S[] {
  return [...skills].sort((a, b) => Number(mine.has(b.slug)) - Number(mine.has(a.slug)));
}

/** How wide a part has to be for a name of this length, at 8 px a letter. */
const nameWidth = (name: string) => 8 * name.length + 12;

/**
 * Names every part of the bar under it in one of two ways: in its block, if all names fit side by
 * side; else a line for each skill, its name over its own piece of the bar, which stands where
 * that skill's share falls. A container query decides, so the first paint is already right.
 */
export function BarLabels({
  skills,
  mine,
  total,
  children,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
  total: number;
  children: React.ReactNode;
}) {
  const ordered = inBarOrder(skills, mine);
  const named = Math.max(
    ...ordered.map((s) => {
      const room = (100 * WEIGHT[s.requirement]) / total;
      return Math.ceil((100 * nameWidth(skillLabel(s))) / room);
    }),
  );
  const id = `bar-${named}`;
  const k = `.${id}`;
  return (
    <div className={`@container/match ${id}`}>
      <style href={id} precedence="bar">
        {`@container match (width >= ${named}px){` +
          `${k} [data-bar]{height:3rem}` +
          `${k} [data-whole]{display:block}` +
          `${k} [data-blocks]{position:absolute;inset:0;flex-direction:row}` +
          `${k} [data-block]{width:var(--share);justify-content:center;border-right-width:2px;padding:0}` +
          `${k} [data-track]{display:none}` +
          `${k} [data-block-name]{text-align:center;white-space:nowrap}` +
          `${k} [data-block="held"] [data-block-name]{color:var(--surface)}}`}
      </style>
      {children}
    </div>
  );
}

/**
 * One ad's match, taken apart: a part per skill, as wide as its weight, the ones you have first.
 * The filled part is the match, and it crosses the 70 % mark exactly when the ad is a match.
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
  const ordered = inBarOrder(skills, mine);
  const percent = (weight: number) => `${(100 * weight) / total}%`;
  const starts = ordered.map((_, i) =>
    ordered.slice(0, i).reduce((w, s) => w + WEIGHT[s.requirement], 0),
  );
  const fill = over ? "bg-over" : "bg-ink-2";
  return (
    <div aria-hidden="true" data-bar className="relative">
      <div data-whole className="absolute inset-0 hidden">
        <div className="absolute inset-0 border-y border-edge" />
        <div
          className={`absolute inset-y-0 left-0 transition-[width,background-color] duration-(--duration-cross) ease-cross ${fill}`}
          style={{ width: percent(have) }}
        />
      </div>
      <div data-blocks className="flex flex-col">
        {ordered.map((s, i) => (
          <div
            key={s.slug}
            data-block={mine.has(s.slug) ? "held" : "missing"}
            className={`relative flex min-w-0 flex-col pb-1.5 ${
              mine.has(s.slug) ? "border-surface" : "border-edge"
            }`}
            style={{ "--share": percent(WEIGHT[s.requirement]) } as React.CSSProperties}
          >
            <span
              data-block-name
              className={`min-w-0 text-sm font-semibold break-words ${
                mine.has(s.slug) ? "text-ink" : "text-ink-2"
              }`}
            >
              {skillLabel(s)}
            </span>
            <span data-track className="relative block h-2.5">
              <span
                data-part
                className={`absolute inset-y-0 ${mine.has(s.slug) ? fill : "border border-edge"}`}
                style={{ left: percent(starts[i]!), width: percent(WEIGHT[s.requirement]) }}
              />
              <span className="absolute -inset-y-0.5 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink" />
            </span>
          </div>
        ))}
      </div>
      {/* The line is marked above and below the bar and never runs through a name. */}
      <div data-rule className="absolute -inset-y-2 left-[70%] w-[1.5px] -translate-x-1/2">
        <span data-mark className="absolute inset-x-0 top-0 h-2 bg-ink" />
        <span data-mark className="absolute inset-x-0 bottom-0 h-2 bg-ink" />
      </div>
      <span
        className="narrow absolute -top-7 left-[70%] -translate-x-1/2 bg-surface px-1 text-sm font-bold text-ink"
        data-number-source="match rule"
      >
        {formatPercent(70)}
      </span>
    </div>
  );
}
