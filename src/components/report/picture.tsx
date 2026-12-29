/**
 * The frozen field, drawn on the server: every scored ad as one dot. Short of the line three
 * groups stand against it, one dot size for all, the nearer the darker; over the line the matching
 * ads pile up, a little larger.
 */
import { Metric } from "@/components/metric";
import { labelTracks, mass, pile } from "@/lib/dot-grid";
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

/** A phone has a tall narrow box for the mass, everything wider a broad one. */
export const SHAPES = [
  { name: "phone", show: "sm:hidden", aspect: 0.85, gap: 7, scale: [1, 1, 1], heap: 2.9 },
  { name: "wide", show: "max-sm:hidden", aspect: 2.05, gap: 2, scale: [1, 1, 1], heap: 1.7 },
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
  return SHAPES.map(({ name, show, ...shape }) => {
    const layout = mass(
      groups.map((g) => g.n),
      shape,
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
}

/** The matching ads, past the line: from just under the total downwards. */
export function Pile({ n, groups }: { n: number; groups: Group[] }) {
  if (n === 0) return null;
  return SHAPES.map(({ name, show, heap, ...shape }) => {
    const layout = mass(
      groups.map((g) => g.n),
      shape,
    );
    // three tenths of the width against the mass's seven
    const width = (layout.width * 3) / 7;
    const dots = pile(n, width, layout.height, heap * layout.blocks[2]!.pitch);
    return (
      <svg
        key={name}
        aria-hidden="true"
        viewBox={`0 0 ${width / dots.cell} ${dots.height}`}
        className={`block w-full ${show}`}
      >
        <Path d={dots.d} stroke="var(--over-dot)" />
      </svg>
    );
  });
}
