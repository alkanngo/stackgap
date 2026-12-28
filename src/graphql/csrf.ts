import { AppError } from "@/server/errors";
import { isSameOrigin } from "@/server/request";

/**
 * Mutations need a JSON POST from this origin or from a client that sends no Origin. A cross-site
 * page cannot send that content type without a preflight, and browsers always send Origin.
 */
export function assertCsrfSafe(request: Request): void {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const origin = request.headers.get("origin");
  if (
    request.method !== "POST" ||
    type !== "application/json" ||
    (origin !== null && !isSameOrigin(request, origin))
  ) {
    throw new AppError("FORBIDDEN", "Mutations need a same-origin JSON POST.", {
      http: { status: 403 },
    });
  }
}
