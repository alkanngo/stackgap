import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { formatCount } from "@/components/metric";
import { longDate } from "@/components/report/report-view";
import { snapshot } from "@/components/report/snapshot";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A frozen Stackgap report: ads over and short of the 70 % line";

const INK = "#121517";
const OVER = "#bd3806";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const report = await findReport((await params).id);
  if (!report) notFound();
  const { counts, skills, histogram } = report.payload;
  const art = snapshot(histogram, size.width, 250);
  const named = skills.slice(0, 8).map((s) => s.name);
  const more = skills.length - named.length;
  const big = { fontSize: 128, fontWeight: 700, lineHeight: 1 };
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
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
          left: size.width * 0.7 - 2,
          width: 4,
          height: size.height - 90,
          background: INK,
        }}
      />
      <div style={{ display: "flex", height: 250, paddingTop: 40 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 420, paddingLeft: 48 }}>
          <div style={{ fontSize: 44, fontWeight: 700 }}>Stackgap</div>
          <div style={{ fontSize: 24, marginTop: 12 }}>
            {named.join(", ") + (more > 0 ? ` and ${more} more` : "")}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            width: 420,
            paddingRight: 28,
          }}
        >
          <div style={big}>{formatCount(counts.short)}</div>
          <div style={{ fontSize: 30 }}>ads short of the line</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", paddingLeft: 28, color: OVER }}>
          <div style={big}>{formatCount(counts.over)}</div>
          <div style={{ fontSize: 30 }}>over the line</div>
        </div>
      </div>
      <div
        style={{ display: "flex", height: 290, alignItems: "flex-end", justifyContent: "center" }}
      >
        <svg width={art.width} height={art.height} viewBox={`0 0 ${art.width} ${art.height}`}>
          <path d={art.short} stroke="#7b848b" strokeWidth={art.dot} strokeLinecap="round" />
          <path d={art.over} stroke="#e2480c" strokeWidth={art.dot} strokeLinecap="round" />
        </svg>
      </div>
      <div style={{ display: "flex", padding: "24px 48px", fontSize: 24 }}>
        Frozen on {longDate(report.createdAt)}
      </div>
    </div>,
    size,
  );
}
