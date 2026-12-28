/**
 * The frozen field, drawn on the server: every scored ad as one dot. Short of the line a single
 * even grid in three groups stands against it; over the line the matching ads pile up, larger.
 */
import { Metric } from "@/components/metric";
import { formatCount } from "@/lib/format";
import { mass, pile, rows } from "@/lib/dot-grid";
import type { Report } from "@/server/reports";

export type Group = {
  key: string;
  n: number;
  label: string;
  /** For a phone, where the three stand close. */
  short: string;
  metric: { id: string; params: Record<string, string> };
};

/** The three groups, far to near: by skills short where the report kept that, else by match. */
export function groupsOf({ id, payload, named }: Report): Group[] {
  const groups = named?.groups;
  if (groups) {
    return (
      [
        ["more", "3 or more short", "3+ short"],
        ["two", "2 short", "2 short"],
        ["one", "1 skill short", "1 short"],
      ] as const
    ).map(([key, label, short]) => ({
      key,
      n: groups[key],
      label,
      short,
      metric: { id: "report.reach", params: { id, group: key } },
    }));
  }
  const h = payload.histogram;
  return (
    [
      ["far", 0, 3, "0–29% match", "0–29%"],
      ["mid", 3, 5, "30–49% match", "30–49%"],
      ["near", 5, 7, "50–69% match", "50–69%"],
    ] as const
  ).map(([key, from, to, label, short]) => ({
    key,
    n: h.slice(from, to).reduce((a, b) => a + b, 0),
    label,
    short,
    metric: { id: "report.match.band", params: { id, band: key } },
  }));
}

/** A phone has a tall narrow box for the mass, everything wider a broad one. */
export const SHAPES = [
  { name: "phone", show: "sm:hidden", aspect: 0.85, gap: 4, minRows: 40 },
  { name: "wide", show: "max-sm:hidden", aspect: 2.05, gap: 3, minRows: 24 },
] as const;

export const TONES = ["var(--dot-quiet)", "var(--dot-short)", "var(--ink)"] as const;

function Path({ d, stroke }: { d: string; stroke: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={0.74}
      strokeLinecap="round"
      strokeDasharray="0 1"
    />
  );
}

/** The mass, with each group's number over it. */
export function Mass({ groups }: { groups: Group[] }) {
  return SHAPES.map(({ name, show, aspect, gap, minRows }) => {
    const layout = mass(
      groups.map((g) => g.n),
      aspect,
      gap,
      minRows,
    );
    const shown = groups.flatMap((g, i) =>
      g.n > 0 ? [{ ...g, i, cols: layout.blocks[i]!.cols }] : [],
    );
    // A label ends where its group does; a narrow group lends the label room from the others.
    const tracks = [
      `minmax(0,${layout.spare}fr)`,
      ...shown.flatMap((g, k) => [
        ...(k ? [`minmax(0.5rem,${gap}fr)`] : []),
        `minmax(max-content,${g.cols}fr)`,
      ]),
    ].join(" ");
    return (
      <div key={name} className={show}>
        <ul className="grid items-end" style={{ gridTemplateColumns: tracks }}>
          {shown.map((g, k) => (
            <li key={g.key} className="text-right leading-tight" style={{ gridColumn: 2 + 2 * k }}>
              <Metric
                {...g.metric}
                value={g.n}
                className="block text-sm font-extrabold sm:text-lg"
              />
              <span
                className="text-xs whitespace-nowrap text-ink-2"
                data-number-source="definition"
              >
                {name === "phone" ? g.short : g.label}
              </span>
            </li>
          ))}
        </ul>
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${layout.width} ${layout.rows}`}
          className="mt-3 block w-full"
        >
          {shown.map((g) => (
            <Path key={g.key} d={layout.blocks[g.i]!.d} stroke={TONES[g.i]!} />
          ))}
        </svg>
      </div>
    );
  });
}

/** The matching ads, past the line. */
export function Pile({ n, groups }: { n: number; groups: Group[] }) {
  if (n === 0) return null;
  return SHAPES.map(({ name, show, aspect, gap, minRows }) => {
    const layout = mass(
      groups.map((g) => g.n),
      aspect,
      gap,
      minRows,
    );
    // three tenths of the width against the mass's seven
    const width = Math.floor((layout.width * 3) / 7);
    const dots = pile(n, width, layout.rows * 0.7);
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
