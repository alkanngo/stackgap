// Temporary: serves the locally fetched payload until GET /api/field exists.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const body = await readFile(join(process.cwd(), "evidence/data/field.json"), "utf8");
    return new Response(body, { headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "no local payload" }, { status: 404 });
  }
}
