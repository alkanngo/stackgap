import { getSql } from "@/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await getSql()`select 1`;
    return Response.json({ ok: true, db: "up" }, { headers });
  } catch (error) {
    console.error("health: database unreachable", error instanceof Error ? error.name : "");
    return Response.json({ ok: false, db: "down" }, { status: 503, headers });
  }
}
