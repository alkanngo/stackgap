/**
 * The frozen field, drawn on the server: every scored ad as one dot. Short of the line three
 * groups stand against it, one dot size for all, the nearer the darker; over the line the matching
 * ads pile up, a little larger.
 */
import { Metric } from "@/components/metric";
import { labelTracks, mass, pile, rowCell, rows } from "@/lib/dot-grid";
import { SHORT_GROUPS } from "@/lib/match/short";
import type { Report } from "@/server/reports";

export type Group = {
  key: string;
  n: number;
  label: string;
  metric: { id: string; params: Record<string, string> };
};

/** The three groups, far to near: by skills short where the report kept that, else by match. */
export function groupsOf({ id, payload, named }: Report): Group[] {
  const groups = named?.groups;
  if (groups) {
    return SHORT_GROUPS.map(([key, skills, away]) => ({
      key,
      n: groups[key],
      // held together, so that a narrow head breaks before "away" only
      label: `${skills.replaceAll(" ", "\u00a0")} ${away}`,
      metric: { id: "report.reach", params: { id, group: key } },
    }));
  }
  const h = payload.histogram;
  return (
    [
      ["far", 0, 3, "0–29%"],
      ["mid", 3, 5, "30–49%"],
      ["near", 5, 7, "50–69%"],
    ] as const
  ).map(([key, from, to, label]) => ({
    key,
    n: h.slice(from, to).reduce((a, b) => a + b, 0),
    label,
    metric: { id: "report.match.band", params: { id, band: key } },
  }));
}

/** Beside the line the mass has a broad box. */
export const SHAPES = [
  { name: "wide", show: "max-lg:hidden", aspect: 2.05, gap: 2, scale: [1, 1, 1], heap: 1.7 },
] as const;

/** Under the line that lies across, each group is a block of rows: so many to a row. */
const ACROSS = [
  { name: "phone", show: "sm:hidden", cols: 48 },
  { name: "tablet", show: "max-sm:hidden lg:hidden", cols: 96 },
] as const;

export const TONES = ["var(--dot-quiet)", "var(--dot-short)", "var(--dot-near)"] as const;

function Path({ d, stroke, pitch = 1 }: { d: string; stroke: string; pitch?: number }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={0.74 * pitch}
      strokeLinecap="round"
      strokeDasharray={`0 ${pitch}`}
    />
  );
}

/** The mass, with each group's number over it. */
export function Mass({ groups }: { groups: Group[] }) {
  // the older reports group by match, which their labels say in full
  const bySkills = groups.some((g) => g.metric.id === "report.reach");
  const beside = SHAPES.map(({ name, show, ...shape }) => {
    // flush: the farthest group starts on the text's left edge, as on the front page
    const layout = mass(
      groups.map((g) => g.n),
      shape,
      true,
    );
    const shown = groups.flatMap((g, i) =>
      g.n > 0 ? [{ ...g, i, cols: layout.blocks[i]!.cols }] : [],
    );
    return (
      <div key={name} className={show}>
        {!bySkills && <p className="text-xs font-bold text-ink-2">Match</p>}
        <ul className="grid items-end" style={{ gridTemplateColumns: labelTracks(layout) }}>
          {shown.map((g, k) => (
            <li
              key={g.key}
              className="group-label report-head text-right leading-tight"
              style={{ gridColumn: 2 + 2 * k }}
            >
              <Metric
                {...g.metric}
                value={g.n}
                className="block text-sm font-extrabold sm:text-lg"
              />{" "}
              <span className="text-xs text-ink-2" data-number-source="definition">
                {g.label}
              </span>
            </li>
          ))}
        </ul>
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="mt-3 block w-full"
        >
          {shown.map((g) => (
            <Path
              key={g.key}
              d={layout.blocks[g.i]!.d}
              pitch={layout.blocks[g.i]!.pitch}
              stroke={TONES[g.i]!}
            />
          ))}
        </svg>
      </div>
    );
  });
  const under = ACROSS.map(({ name, show, cols }) => (
    <ul key={name} className={`space-y-2.5 pt-1.5 ${show}`}>
      {groups
        .map((g, i) => ({ ...g, i }))
        .filter((g) => g.n > 0)
        .reverse()
        .map((g) => (
          <li key={g.key}>
            <p className="flex items-baseline gap-1.5">
              <Metric {...g.metric} value={g.n} className="text-sm font-extrabold" />
              <span className="text-xs text-ink-2" data-number-source="definition">
                {g.label}
              </span>
            </p>
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${cols} ${Math.ceil(g.n / cols)}`}
              className="mt-1 block w-full"
            >
              <Path d={rows(g.n, cols).d} stroke={TONES[g.i]!} />
            </svg>
          </li>
        ))}
    </ul>
  ));
  return (
    <>
      {beside}
      {under}
    </>
  );
}

/** The dots that the next skill would add: rings in the places they would take. */
function Rings({ from, n, cols }: { from: number; n: number; cols: number }) {
  return (
    <g data-rings fill="none" stroke="var(--over-dot)" strokeWidth={0.14}>
      {Array.from({ length: n }, (_, i) => {
        const [cx, cy] = rowCell(from + i, cols);
        return <circle key={i} cx={cx} cy={cy} r={0.3} />;
      })}
    </g>
  );
}

/**
 * The matching ads, past the line: from just under the total downwards, and after them the rings of
 * the `more` that the next skill would add, as the front page shows them.
 */
export function Pile({ n, more, groups }: { n: number; more: number; groups: Group[] }) {
  const all = n + more;
  if (all === 0) return null;
  // across the line: beside the words, never much higher than two fifths of its own width
  const cols = Math.max(20, Math.ceil(Math.sqrt(all * 2.5)));
  const turned = (
    <svg
      key="across"
      aria-hidden="true"
      viewBox={`0 0 ${cols} ${Math.ceil(all / cols)}`}
      className="block w-full max-w-60 lg:hidden"
    >
      {n > 0 && <Path d={rows(n, cols).d} stroke="var(--over-dot)" />}
      <Rings from={n} n={more} cols={cols} />
    </svg>
  );
  const beside = SHAPES.map(({ name, show, heap, ...shape }) => {
    const layout = mass(
      groups.map((g) => g.n),
      shape,
      true,
    );
    // three tenths of the width against the mass's seven
    const width = (layout.width * 3) / 7;
    const dots = pile(all, width, layout.height, heap * layout.blocks[2]!.pitch);
    const across = Math.max(1, Math.floor(width / dots.cell));
    return (
      <svg
        key={name}
        aria-hidden="true"
        viewBox={`0 0 ${width / dots.cell} ${dots.height}`}
        className={`block w-full ${show}`}
      >
        {n > 0 && <Path d={rows(n, across).d} stroke="var(--over-dot)" />}
        <Rings from={n} n={more} cols={across} />
      </svg>
    );
  });
  return (
    <>
      {beside}
      {turned}
    </>
  );
}
