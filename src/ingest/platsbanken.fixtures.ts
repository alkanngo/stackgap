/** A made-up JobStream for the tests: snapshot and stream bodies, whole or cut. */
import type { OpenStream } from "./http";

export const hit = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  headline: "Developer",
  webpage_url: `https://example.test/${id}`,
  publication_date: "2026-12-01T10:00:00",
  removed: false,
  occupation: { concept_id: "abc", label: "Systemutvecklare" },
  occupation_field: { concept_id: "apaJ_2ja_LuF", label: "Data/IT" },
  description: { text: "Requirements\n- Java\n- Docker" },
  employer: { name: "Test AB" },
  workplace_address: { municipality: "Lund", country: "Sverige" },
  workplace_model: null,
  ...over,
});

export const removal = (id: string) => ({ id, removed: true, removed_date: "2026-12-02T10:00:00" });

/** A body in small pieces, so that no item arrives in one. */
export async function* chunked(text: string, size = 7) {
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
}

export function source({
  snapshot = [] as object[],
  stream = [] as object[],
  cutSnapshot = false,
  cutStream = false,
}) {
  const asked: string[] = [];
  const open: OpenStream = async (url) => {
    asked.push(url);
    const whole = url.includes("/snapshot");
    const text = JSON.stringify(whole ? snapshot : stream);
    const cut = whole ? cutSnapshot : cutStream;
    return chunked(cut ? text.slice(0, -1) : text);
  };
  return { open, asked };
}
