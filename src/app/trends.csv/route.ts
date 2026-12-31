import { AppError } from "@/server/errors";
import { hiringCsv, trendsCsv } from "@/server/trends";

export const dynamic = "force-dynamic";

/**
 * `GET /trends.csv`: what /trends opens on, the Hacker News quarters; `?data=sweden` the Swedish
 * months. Either optionally with `?skills=react,go`.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const skills = params.get("skills")?.split(",").filter(Boolean);
  const sweden = params.get("data") === "sweden";
  try {
    return new Response(await (sweden ? trendsCsv : hiringCsv)(skills), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8; header=present",
        "Content-Disposition": `attachment; filename="stackgap-trends${sweden ? "" : "-hn"}.csv"`,
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    });
  } catch (error) {
    if (error instanceof AppError) return new Response(error.message, { status: 400 });
    throw error;
  }
}
