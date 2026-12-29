import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { groupsOf, SHAPES } from "@/components/report/picture";
import { gain, longDate, skillList } from "@/components/report/words";
import { mass, pile } from "@/lib/dot-grid";
import { formatCount } from "@/lib/format";
import { SHORT_HEADING } from "@/lib/match/short";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "A frozen Stackgap report: every scored ad as a dot, short of the line or over it";

const INK = "#121517";
const OVER = "#bd3806";
const TONES = ["#aab1b6", "#7b848b", INK];
/** 70 % of the width. */
const LINE = 840;
/** The box of the mass, against the line. */
const BOX = { left: 48, width: LINE - 48 - 14, height: 320, top: 262 };

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const report = await findReport((await params).id);
  if (!report) notFound();
  const { payload } = report;
  const { counts } = payload;
  const groups = groupsOf(report);
  const { heap, ...shape } = SHAPES[1];
  const layout = mass(
    groups.map((g) => g.n),
    { ...shape, aspect: BOX.width / BOX.height },
  );
  const cell = BOX.width / layout.width;
  const room = (size.width - LINE - 48) / cell;
  const dots = pile(counts.over, room, (BOX.height - 40) / cell, heap);
  const column = { display: "flex", flexDirection: "column" } as const;
  const dotted = { fill: "none", strokeWidth: 0.74, strokeLinecap: "round" } as const;
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#f4f5f5",
        color: INK,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: LINE - 2,
          width: 4,
          background: INK,
        }}
      />
      <div style={{ ...column, position: "absolute", left: 48, top: 28, width: LINE - 80 }}>
        <div style={{ fontSize: 26, fontWeight: 700 }}>Stackgap</div>
        <div style={{ fontSize: 40, fontWeight: 700, marginTop: 10, lineHeight: 1.2 }}>
          {gain(payload)}
        </div>
        <div style={{ fontSize: 22, marginTop: 8 }}>{skillList(payload.skills)}</div>
      </div>
      <div style={{ ...column, position: "absolute", left: LINE + 28, top: 48, color: OVER }}>
        <div style={{ fontSize: 150, fontWeight: 700, lineHeight: 1 }}>
          {formatCount(counts.over)}
        </div>
        <div style={{ fontSize: 30, color: INK }}>
          {counts.over === 1 ? "ad matches" : "ads match"}
        </div>
        <div style={{ fontSize: 20, color: INK }}>70% match or more</div>
      </div>
      <div
        style={{ display: "flex", position: "absolute", left: 48, top: BOX.top - 80, fontSize: 18 }}
      >
        {groups[0]!.metric.id === "report.reach" ? SHORT_HEADING : "Match"}
      </div>
      {groups.map((g, i) => {
        const { n, cols, right: end = 0 } = layout.blocks[i]!;
        // from where the block ends to the line
        const right = (layout.width - end) * cell;
        if (n === 0 || cols === 0) return null;
        return (
          <div
            key={g.key}
            style={{
              ...column,
              position: "absolute",
              right: size.width - BOX.left - BOX.width + right,
              top: BOX.top - 48,
              alignItems: "flex-end",
              lineHeight: 1.15,
            }}
          >
            <div style={{ fontSize: 24 }}>{formatCount(n)}</div>
            <div style={{ fontSize: 16, color: "#474f55" }}>{g.label}</div>
          </div>
        );
      })}
      <svg
        width={BOX.width}
        height={BOX.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{ position: "absolute", left: BOX.left, top: BOX.top }}
      >
        {layout.blocks.map((b, i) => (
          <path
            key={i}
            d={b.d}
            stroke={TONES[i]}
            {...dotted}
            strokeWidth={0.74 * b.pitch}
            strokeDasharray={`0 ${b.pitch}`}
          />
        ))}
      </svg>
      {counts.over > 0 && (
        <svg
          width={dots.width * dots.cell * cell}
          height={dots.height * dots.cell * cell}
          viewBox={`0 0 ${dots.width} ${dots.height}`}
          style={{ position: "absolute", left: LINE + 28, top: BOX.top + 16 }}
        >
          <path d={dots.d} stroke="#e2480c" strokeDasharray="0 1" {...dotted} />
        </svg>
      )}
      <div style={{ display: "flex", position: "absolute", left: 48, bottom: 14, fontSize: 20 }}>
        {`${formatCount(counts.short)} ads short of the line. Frozen on ${longDate(report.createdAt)}.`}
      </div>
    </div>,
    size,
  );
}
