/**
 * The frozen field, drawn on the server: every scored ad as one dot. Short of the line three
 * groups stand against it, the nearer the larger; over the line the matching ads pile up, largest.
 */
import { Metric } from "@/components/metric";
import { formatCount } from "@/lib/format";
import { labelTracks, mass, pile, rows } from "@/lib/dot-grid";
import { SHORT_GROUPS, SHORT_HEADING } from "@/lib/match/short";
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
    return SHORT_GROUPS.map(([key, label]) => ({
      key,
      n: groups[key],
      label,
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
  { name: "phone", show: "sm:hidden", aspect: 0.85, gap: 3, scale: [1, 1.5, 2.3], heap: 3.3 },
  { name: "wide", show: "max-sm:hidden", aspect: 2.05, gap: 2, scale: [1, 1.43, 2], heap: 3.2 },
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
        <p className="text-xs font-bold text-ink-2">{bySkills ? SHORT_HEADING : "Match"}</p>
        <ul className="grid items-end" style={{ gridTemplateColumns: labelTracks(layout) }}>
          {shown.map((g, k) => (
            <li key={g.key} className="text-right leading-tight" style={{ gridColumn: 2 + 2 * k }}>
              <span
                className="text-xs whitespace-nowrap text-ink-2"
                data-number-source="definition"
              >
                {g.label}
              </span>
              <Metric
                {...g.metric}
                value={g.n}
                className="block text-sm font-extrabold sm:text-lg"
              />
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
    const largest = heap * Math.sqrt(80 / Math.max(80, n));
    const dots = pile(n, width, layout.height, Math.max(largest, 1.15 * layout.blocks[2]!.pitch));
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

/** Ads with no score: counted, and drawn faintly across the whole width. */
export function Unscored({ n }: { n: number }) {
  return SHAPES.map(({ name, show }) => {
    const dots = rows(n, name === "phone" ? 80 : 190);
    return (
      <svg
        key={name}
        aria-hidden="true"
        viewBox={`0 0 ${dots.width} ${dots.height}`}
        className={`mt-2 block w-full opacity-50 ${show}`}
      >
        <Path d={dots.d} stroke="var(--dot-quiet)" />
      </svg>
    );
  });
}

export const totalSize = (n: number) =>
  // as large as the column over the line lets this many digits be
  `min(10.5rem, ${Math.floor(125 / Math.max(2, formatCount(n).length))}cqi)`;
