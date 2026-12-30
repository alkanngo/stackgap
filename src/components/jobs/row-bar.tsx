import { matchOf, type JobRowSkill } from "./model";
import { inBarOrder, WEIGHT } from "./skill-bar";

/**
 * A row's bar: one thin segment per skill, as wide as its weight, yours first and filled, the
 * missing ones hollow, with a tick at 70 %. The same at every width; the names are the text's.
 * Orange only from the line on, as on the ad's page.
 */
export function RowBar({
  skills,
  mine,
}: {
  skills: readonly JobRowSkill[];
  mine: ReadonlySet<string>;
}) {
  if (matchOf(skills, mine).percent === null) return null;
  const { over } = matchOf(skills, mine);
  const total = skills.reduce((w, s) => w + WEIGHT[s.requirement], 0);
  return (
    <div data-match className="py-1.5">
      <div aria-hidden="true" data-bar className="relative flex h-1.5 gap-0.5">
        {inBarOrder(skills, mine).map((s) => (
          <span
            key={s.slug}
            data-block={mine.has(s.slug) ? "held" : "missing"}
            className={`min-w-0 ${
              mine.has(s.slug) ? (over ? "bg-over" : "bg-ink-2") : "border border-edge"
            }`}
            style={{ flex: `${WEIGHT[s.requirement] / total} 1 0` }}
          />
        ))}
        <span
          data-rule
          className="absolute -inset-y-[3px] left-[70%] w-[1.5px] -translate-x-1/2 bg-ink"
        />
      </div>
    </div>
  );
}
