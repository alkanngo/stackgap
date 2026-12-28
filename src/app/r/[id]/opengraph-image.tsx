import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { gain, longDate, skillList } from "@/components/report/words";
import { formatCount } from "@/lib/format";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A frozen Stackgap report: the ads that match a set of skills";

const INK = "#121517";
const OVER = "#bd3806";
/** 70 % of the width. */
const LINE = 840;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const report = await findReport((await params).id);
  if (!report) notFound();
  const { payload, named } = report;
  const { counts } = payload;
  const next = gain(payload);
  const column = { display: "flex", flexDirection: "column" } as const;
  return new ImageResponse(
    <div
      style={{
        ...column,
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
      <div style={{ display: "flex", padding: "40px 48px 0", fontSize: 30, fontWeight: 700 }}>
        Stackgap
      </div>
      <div style={{ display: "flex", marginTop: 24 }}>
        <div style={{ ...column, width: LINE, padding: "0 32px 0 48px" }}>
          <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.15 }}>
            {`${formatCount(counts.over)} ${counts.over === 1 ? "ad matches" : "ads match"} these skills.`}
          </div>
          <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.15 }}>{next}</div>
          <div style={{ fontSize: 26, marginTop: 16 }}>{skillList(payload.skills)}</div>
        </div>
        <div style={{ ...column, paddingLeft: 32, color: OVER }}>
          <div style={{ fontSize: 150, fontWeight: 700, lineHeight: 1 }}>
            {formatCount(counts.over)}
          </div>
          <div style={{ fontSize: 30 }}>over the line</div>
        </div>
      </div>
      <div style={{ ...column, marginTop: 36 }}>
        {(named?.matches.slice(0, 3) ?? []).map((ad) => (
          <div key={ad.id} style={{ display: "flex", marginTop: 14 }}>
            <div
              style={{
                display: "block",
                width: LINE,
                padding: "0 32px 0 48px",
                fontSize: 28,
                overflow: "hidden",
                whiteSpace: "nowrap",
                textOverflow: "ellipsis",
              }}
            >
              {`${ad.title}, ${ad.company}`}
            </div>
            <div style={{ display: "flex", paddingLeft: 32, fontSize: 28, color: OVER }}>
              {`${ad.percent}%`}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", position: "absolute", left: 48, bottom: 28, fontSize: 24 }}>
        {`${formatCount(counts.short)} ads short of the line. Frozen on ${longDate(report.createdAt)}.`}
      </div>
    </div>,
    size,
  );
}
