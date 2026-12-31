import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { plural } from "@/lib/plural";
import { groupsOf, SHAPES } from "@/components/report/picture";
import { BOX, HEAD, HEIGHT, LINE, WIDTH, ogLayout } from "@/components/report/og-layout";
import type { TextBox } from "@/components/report/og-layout";
import { gain, longDate, regionWords, skillList } from "@/components/report/words";
import { mass, pile } from "@/lib/dot-grid";
import { formatCount } from "@/lib/format";
import { parseRegion } from "@/lib/regions";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";
const size = { width: WIDTH, height: HEIGHT };

const INK = "#121517";
const OVER = "#bd3806";
const TONES = ["#aab1b6", "#7b848b", INK];
/** Each line in a box of its own, so that the drawing wraps nothing by itself. */
function Words({
  at,
  color = INK,
  weight = 400,
}: {
  at: TextBox;
  color?: string;
  weight?: 400 | 700;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        position: "absolute",
        left: at.x,
        top: at.y,
        color,
        fontSize: at.size,
        fontWeight: weight,
        lineHeight: at.height / at.lines.length / at.size,
      }}
    >
      {at.lines.map((line, i) => (
        <div key={i} style={{ whiteSpace: "nowrap" }}>
          {line}
        </div>
      ))}
    </div>
  );
}

/** A route and not the file convention, which does not see `?region=`. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const region = new URL(request.url).searchParams.get("region");
  const report = await findReport(
    (await params).id,
    region === null ? undefined : parseRegion(region),
  );
  if (!report) notFound();
  const { payload } = report;
  const { counts } = payload;
  const groups = groupsOf(report);
  const { heap, ...shape } = SHAPES[0];
  const layout = mass(
    groups.map((g) => g.n),
    { ...shape, aspect: BOX.width / BOX.height },
  );
  const cell = BOX.width / layout.width;
  const room = (size.width - LINE - 48) / cell;
  const dots = pile(counts.over, room, (BOX.height - 40) / cell, heap);
  const { before, after } = regionWords(report.region);
  const at = ogLayout({
    // the region, where it is not every ad
    brand: before || after ? `Stackgap: ${before}ads${after}` : "Stackgap",
    title: gain(report),
    skills: skillList(payload.skills),
    match: groups[0]!.metric.id === "report.reach" ? "" : "Match",
    groups: groups.map((g, i) => {
      const { n, cols, right } = layout.blocks[i]!;
      const end = n === 0 || cols === 0 || right === undefined ? null : BOX.left + right * cell;
      return { number: formatCount(n), label: g.label, end };
    }),
    over: {
      number: formatCount(counts.over),
      caption: counts.over === 1 ? "ad matches" : "ads match",
    },
    footer: `${formatCount(counts.short)} ${plural(counts.short, "ad", "ads")} short of the line. Frozen on ${longDate(report.createdAt)}.`,
  });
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
      <Words at={at.brand} weight={700} />
      <Words at={at.title} weight={700} />
      <Words at={at.skills} />
      <Words at={at.number} weight={700} color={OVER} />
      <Words at={at.caption} />
      <Words at={at.line} />
      {at.match && <Words at={at.match} />}
      {at.heads.map(
        (head, i) =>
          head && (
            <div
              key={groups[i]!.key}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                position: "absolute",
                left: head.x,
                top: head.y,
                width: head.width,
                lineHeight: 1.15,
              }}
            >
              {head.lines.map((line, k) => (
                <div
                  key={k}
                  style={{
                    whiteSpace: "nowrap",
                    fontSize: k ? HEAD.label : HEAD.number,
                    color: k ? "#474f55" : INK,
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          ),
      )}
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
      <Words at={at.footer} />
    </div>,
    size,
  );
}
