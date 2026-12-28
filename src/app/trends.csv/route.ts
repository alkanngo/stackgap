import { AppError } from "@/server/errors";
import { trendsCsv } from "@/server/trends";

export const dynamic = "force-dynamic";

/** `GET /trends.csv`, optionally `?skills=react,go`. */
export async function GET(request: Request) {
  const skills = new URL(request.url).searchParams.get("skills")?.split(",").filter(Boolean);
  try {
    return new Response(await trendsCsv(skills), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8; header=present",
        "Content-Disposition": 'attachment; filename="stackgap-trends.csv"',
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    });
  } catch (error) {
    if (error instanceof AppError) return new Response(error.message, { status: 400 });
    throw error;
  }
}
