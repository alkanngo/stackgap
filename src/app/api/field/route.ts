import { etagFor, getFieldPayload, matchesEtag } from "@/server/field";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const body = JSON.stringify(await getFieldPayload());
  const etag = etagFor(body);
  const headers = {
    "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    ETag: etag,
  };
  if (matchesEtag(request.headers.get("if-none-match"), etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, {
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}
