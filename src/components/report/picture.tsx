/**
 * The frozen field, drawn on the server: every scored ad as one dot. Short of the line three
 * groups stand against it, the nearer the darker and the farthest smaller; over the line the matching
 * ads pile up, larger.
 */
import { Metric } from "@/components/metric";
import { FAR, MATCH_CELLS, MATCH_COLUMNS, UNSCORED_PITCH } from "@/field/layout";
import { columnCell, labelTracks, mass, rowCell, rows } from "@/lib/dot-grid";
import { SHORT_GROUPS } from "@/lib/match/short";
import type { Report } from "@/server/reports";

export type Group = {
  key: string;
  n: number;
  label: string;
  metric: { id: string; params: Record<string, string> };
};

/** What a metric of a report is asked with: the region only where it is not the made one. */
export function frozenOf({
  id,
  region,
  madeFor,
}: Pick<Report, "id" | "region" | "madeFor">): Record<string, string> {
  return region === madeFor ? { id } : { id, region };
}

/** The three groups, far to near: by skills short where the report kept that, else by match. */
export function groupsOf({ id, payload, named, region, madeFor }: Report): Group[] {
  const groups = named?.groups;
  const of = frozenOf({ id, region, madeFor });
  if (groups) {
    return SHORT_GROUPS.map(([key, skills, away]) => ({
      key,
      n: groups[key],
      // held together, so that a narrow head breaks before "away" only
      label: `${skills.replaceAll(" ", "\u00a0")} ${away}`,
      metric: { id: "report.reach", params: { ...of, group: key } },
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
    metric: { id: "report.match.band", params: { ...of, band: key } },
  }));
}

/** Size follows distance, as on the front page: the far group and the unscored are smaller. */
const sizeOf = (i: number) => (i === 0 ? FAR : 1);

/** Beside the line the mass has a broad box. */
export const SHAPES = [
  { name: "wide", show: "max-lg:hidden", aspect: 1.9, gap: 2, scale: [FAR, 1, 1], heap: 1.7 },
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

/** An ad on offer, where it is: the dot hollowed out. */
function Ring({ cx, cy, pitch }: { cx: number; cy: number; pitch: number }) {
  return (
    <circle
      data-ring
      cx={cx}
      cy={cy}
      r={0.37 * pitch - 0.06 * pitch}
      fill="var(--surface)"
      stroke="var(--over-dot)"
      strokeWidth={0.16 * pitch}
    />
  );
}

/**
 * The mass, with each group's number over it. `ringed` of the nearest group, those nearest the
 * line, are the ads the next skill would move.
 */
export function Mass({
  groups,
  ringed = 0,
  rings,
  label,
}: {
  groups: Group[];
  ringed?: number;
  /** How many of them stand in each group; all in the nearest where the report kept no count. */
  rings?: { one: number; two: number };
  /** What the rings are: a third row of the nearest group's head. */
  label?: React.ReactNode;
}) {
  const nearest = groups.findLastIndex((g) => g.n > 0);
  const ringsIn = (g: Group, i: number) => {
    const kept = g.key === "one" || g.key === "two" ? rings?.[g.key] : 0;
    return Math.min(rings ? (kept ?? 0) : i === nearest ? ringed : 0, g.n);
  };
  // the rings are named over the group that holds most of them
  const named = rings && rings.two > rings.one ? groups.findIndex((g) => g.key === "two") : nearest;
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
        {label}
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
          {shown.map((g) => {
            const block = layout.blocks[g.i]!;
            return Array.from({ length: ringsIn(g, g.i) }, (_, k) => {
              const [cx, cy] = columnCell(block.right!, block, k);
              return <Ring key={k} cx={cx} cy={cy} pitch={block.pitch} />;
            });
          })}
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
              {g.i === named && label && <span className="ml-auto">{label}</span>}
            </p>
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${cols} ${Math.ceil(g.n / Math.round(cols / sizeOf(g.i))) * (cols / Math.round(cols / sizeOf(g.i)))}`}
              className="mt-1 block w-full"
            >
              <g transform={`scale(${cols / Math.round(cols / sizeOf(g.i))})`}>
                <Path d={rows(g.n, Math.round(cols / sizeOf(g.i))).d} stroke={TONES[g.i]!} />
                {Array.from({ length: ringsIn(g, g.i) }, (_, k) => {
                  const [cx, cy] = rowCell(k, Math.round(cols / sizeOf(g.i)));
                  return <Ring key={k} cx={cx} cy={cy} pitch={1} />;
                })}
              </g>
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

/** Where the mass beside the line puts its dots: the matches and the rest follow the same grid. */
function gridOf(groups: Group[]) {
  const layout = mass(
    groups.map((g) => g.n),
    SHAPES[0],
    true,
  );
  // the grid of the near groups, whose cell is one unit
  return { width: layout.width, rows: layout.height, pitch: 1 };
}

/**
 * A match is two cells by two of the mass's grid, as on the front page, while the matches and the
 * rings fit the room for them so; else one cell. `along` is how many large ones there is room for
 * across the rows (or columns) of `lines` cells.
 */
function mate(all: number, lines: number, along: number) {
  const cells = all <= Math.floor(lines / 2) * along ? 2 : 1;
  return { cells, lines: Math.floor(lines / cells) };
}

/** How much of the mass's width the matches' columns take, with room for nine large ones. */
export function pileShare(all: number, groups: Group[]) {
  const grid = gridOf(groups);
  const { cells, lines } = mate(all, grid.rows, MATCH_COLUMNS / MATCH_CELLS);
  return (Math.max(MATCH_COLUMNS, Math.ceil(all / lines) * cells) * grid.pitch) / grid.width;
}

/**
 * The matching ads, past the line, on the mass's grid: beside it in columns of its rows, turned in
 * rows of its width, filled from the line outwards. Matches only:
 * the line means one thing.
 */
export function Pile({ n: all, groups }: { n: number; groups: Group[] }) {
  if (all === 0) return null;
  const grid = gridOf(groups);
  const beside = mate(all, grid.rows, MATCH_COLUMNS / MATCH_CELLS);
  const columns = Math.ceil(all / beside.lines) * beside.cells;
  const place = (k: number) =>
    [
      (Math.floor(k / beside.lines) + 0.5) * beside.cells,
      ((k % beside.lines) + 0.5) * beside.cells,
    ] as const;
  const dot = (k: number, at: (k: number) => readonly [number, number], size: number) => {
    const [cx, cy] = at(k);
    return <circle key={k} cx={cx} cy={cy} r={0.37 * size} fill="var(--over-dot)" />;
  };
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${columns} ${grid.rows}`}
        className="block max-lg:hidden"
        // the mass's share of the report less its gutter: one unit of it, on this side too
        style={{
          width: `calc((var(--mass) - 0.75rem - 3px) * ${(columns * grid.pitch) / grid.width})`,
        }}
      >
        {Array.from({ length: all }, (_, k) => dot(k, place, beside.cells))}
      </svg>
      {ACROSS.map(({ name, show, cols }) => {
        const across = mate(all, cols, 8);
        const high = Math.ceil(all / across.lines) * across.cells;
        const up = (k: number) => {
          const [x, y] = rowCell(k, across.lines);
          return [x * across.cells, high - y * across.cells] as const;
        };
        return (
          <svg
            key={name}
            aria-hidden="true"
            viewBox={`0 0 ${cols} ${high}`}
            className={`block w-full ${show}`}
          >
            {Array.from({ length: all }, (_, k) => dot(k, up, across.cells))}
          </svg>
        );
      })}
    </>
  );
}

/** Every live ad is a dot: those without a score under the field, small and pale: a quiet strip. */
export function Unscored({ n, groups }: { n: number; groups: Group[] }) {
  if (n === 0) return null;
  const grid = gridOf(groups);
  const wide = {
    name: "wide",
    show: "max-lg:hidden",
    // under mass and matches: the report's width, of which the mass takes 565 of 1000 parts
    cols: Math.floor((grid.width * 1000) / 565 / grid.pitch / UNSCORED_PITCH),
  };
  const small = ACROSS.map((across) => ({
    ...across,
    cols: Math.round(across.cols / UNSCORED_PITCH),
  }));
  return (
    <>
      {[wide, ...small].map(({ name, show, cols }) => {
        const { d, height } = rows(n, cols);
        return (
          <svg
            key={name}
            aria-hidden="true"
            viewBox={`0 0 ${cols} ${height}`}
            className={`mt-1 block w-full ${show}`}
          >
            <Path d={d} stroke="var(--dot-faint)" />
          </svg>
        );
      })}
    </>
  );
}
