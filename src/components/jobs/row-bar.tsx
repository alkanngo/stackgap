import { matchOf, type JobRowSkill } from "./model";
import { inBarOrder, WEIGHT } from "./skill-bar";

/** A row narrower than this keeps the text line and the thin bar, however short the names. */
const NAMED_FROM = 900;

/** How wide a block has to be for a name of this length, in the row's small type. */
const nameWidth = (name: string) => 7 * name.length + 16;

/** The bar with names in its blocks, for a row at least `from` wide. It replaces the text line. */
const namedCss = (k: string, from: number) =>
  `@container row (width >= ${from}px){` +
  `${k} [data-row-bar]{padding-block:.375rem}` +
  `${k} [data-bar]{height:1.5rem;display:block}` +
  `${k} [data-fill]{display:none}` +
  `${k} [data-block-name]{display:block}` +
  `${k} [data-block=held]{background:color-mix(in srgb,var(--tone) 16%,var(--surface))}` +
  `${k} [data-block=missing]{background:var(--surface)}` +
  `${k} [data-outline]{border:2px solid var(--ink)}` +
  // the line stands above and below the bar, and never runs through a name
  `${k} [data-rule]{background:none;box-shadow:none}` +
  `${k} [data-mark]{display:block}` +
  `${k} [data-skill-line]{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}` +
  `}`;

/** The class and style of a row, whose container is `row`: from which width its bar has names. */
export function namedBar(skills: readonly JobRowSkill[], scored: boolean) {
  if (!scored) return null;
  const total = skills.reduce((w, s) => w + WEIGHT[s.requirement], 0);
  const from = Math.max(
    NAMED_FROM,
    ...skills.map((s) => Math.ceil((nameWidth(s.name) * total) / WEIGHT[s.requirement])),
  );
  const id = `row-bar-${from}`;
  return { id, css: namedCss(`.${id}`, from) };
}

/**
 * A row's bar: a block per skill, as wide as its weight, yours first, across the whole content
 * width, so that its 70 % is the page's rule. Narrow, it is thin, and a full match has none.
 */
export function RowBar({
  skills,
  mine,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
}) {
  const { percent, over, have, total } = matchOf(skills, mine);
  if (percent === null) return null;
  return (
    <div
      data-match
      data-row-bar
      className={`py-1 ${percent === 100 ? "max-sm:py-0" : ""}`}
      style={{ "--tone": over ? "var(--over)" : "var(--ink-2)" } as React.CSSProperties}
    >
      <div
        aria-hidden="true"
        data-bar
        className={`relative h-1.5 ${percent === 100 ? "max-sm:hidden" : ""}`}
      >
        <div
          data-fill
          className={`absolute inset-y-0 left-0 ${over ? "bg-over" : "bg-ink-2"}`}
          style={{ width: `${(100 * have) / total}%` }}
        />
        <div className="absolute inset-0 flex">
          {inBarOrder(skills, mine).map((s) => (
            <div
              key={s.slug}
              data-block={mine.has(s.slug) ? "held" : "missing"}
              className="relative flex min-w-0 items-center justify-center border-r-2 border-surface last:border-r-0"
              style={{ width: `${(100 * WEIGHT[s.requirement]) / total}%` }}
            >
              {!mine.has(s.slug) && (
                <span data-outline className="absolute inset-0 border border-edge" />
              )}
              <span
                data-block-name
                title={s.name}
                data-number-source="skill names"
                className={`relative hidden max-w-full truncate px-1 text-xs text-ink ${
                  mine.has(s.slug) ? "font-medium" : "font-bold"
                }`}
              >
                {s.name}
              </span>
            </div>
          ))}
        </div>
        {/* Thin, the line passes through a clear gap in the bar. */}
        <div
          data-rule
          className="absolute -inset-y-1 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink shadow-[0_0_0_3px_var(--surface)]"
        >
          <span data-mark className="absolute inset-x-0 top-0 hidden h-1 bg-ink" />
          <span data-mark className="absolute inset-x-0 bottom-0 hidden h-1 bg-ink" />
        </div>
      </div>
    </div>
  );
}
