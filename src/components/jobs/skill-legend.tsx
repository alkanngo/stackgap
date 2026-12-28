import type { JobRowSkill } from "./model";

const SWATCH = { required: "w-5", unknown: "w-4", preferred: "w-2.5" } as const;

/**
 * The names of a bar's blocks, listed under it in the bar's order: held ones filled, and each
 * swatch as long as its block is wide. Names stay out of the blocks, where the line would strike
 * through them and a narrow block would cut them. Keep it on the short side of the line.
 */
export function SkillLegend({
  skills,
  held,
  over,
  numbered = false,
}: {
  /** In the order of the blocks. */
  skills: readonly (Pick<JobRowSkill, "slug" | "requirement"> & { name: string })[];
  held: ReadonlySet<string>;
  over: boolean;
  /** Entries carry their block's number, for blocks too narrow for a name. */
  numbered?: boolean;
}) {
  const entry = (s: (typeof skills)[number], i: number) => (
    <li key={s.slug} className="flex max-w-full items-center gap-1.5">
      {numbered && (
        <span
          data-chip
          className={`min-w-5 shrink-0 border px-1 text-center text-xs font-semibold ${
            held.has(s.slug)
              ? over
                ? "border-over bg-over text-surface"
                : "border-ink-2 bg-ink-2 text-surface"
              : "border-edge text-ink"
          }`}
        >
          {i + 1}
        </span>
      )}
      <span
        data-swatch
        className={`h-3 shrink-0 border ${numbered ? "hidden" : ""} ${SWATCH[s.requirement]} ${
          held.has(s.slug)
            ? over
              ? "border-over bg-over"
              : "border-ink-2 bg-ink-2"
            : "border-edge"
        }`}
      />
      <span className={`min-w-0 break-words ${held.has(s.slug) ? "font-semibold" : ""}`}>
        {s.name}
      </span>
    </li>
  );
  const entries = skills.map((s, i) => ({ s, i }));
  // Numbered legends can fall into two groups, which show as such only when the bar says so.
  const groups = numbered
    ? [
        { name: "You have", list: entries.filter((e) => held.has(e.s.slug)) },
        { name: "You lack", list: entries.filter((e) => !held.has(e.s.slug)) },
      ]
    : [{ name: null, list: entries }];
  return (
    <div
      aria-hidden="true"
      data-legend
      data-number-source="skill names"
      className="flex flex-wrap gap-x-4 gap-y-1 py-2 text-sm"
    >
      {groups.map(
        (group) =>
          group.list.length > 0 && (
            <div key={group.name ?? "all"} data-group className="contents">
              {group.name && (
                <p data-group-name className="hidden font-semibold text-ink-3">
                  {group.name}
                </p>
              )}
              <ul className="contents">{group.list.map((e) => entry(e.s, e.i))}</ul>
            </div>
          ),
      )}
    </div>
  );
}
