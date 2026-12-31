/** Greenhouse job board API: one request returns every open job of a board. */
import { decodeHTML } from "entities";
import { z } from "zod";
import type { AdLocation } from "../contract";
import { isPlaceless, isRemoteText, placesOf, tidy } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { at, toResult, type Draft } from "./normalize";
import { isTechRole } from "./roles";
import type { Board } from "./boards";

const named = z.object({ name: z.string().nullish() });
const office = z.object({ name: z.string().nullish(), location: z.string().nullish() });
const jobSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  absolute_url: z.string(),
  location: named.nullish(),
  offices: z.array(office).nullish(),
  departments: z.array(named).nullish(),
  content: z.string().nullish(),
  first_published: z.string().nullish(),
  language: z.string().nullish(),
});
export type GreenhouseJob = z.infer<typeof jobSchema>;

const responseSchema = z.object({
  jobs: z.array(jobSchema),
  meta: z.object({ total: z.number().int().nonnegative() }).nullish(),
});

export const greenhouseUrl = (board: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`;

/**
 * The places of a job. `location` wins when it names one. Offices count only when it names none:
 * all of them when it says how one works ("Hybrid"), and for a bare "Remote" those that are
 * themselves remote or a whole country or area, which is where the job is said to be open to.
 */
function placesFor(job: GreenhouseJob): AdLocation[] {
  const main = job.location?.name?.trim() ?? "";
  const stated = placesOf([main]);
  if (stated.length) return stated;
  const placeless = isPlaceless(main);
  if (!placeless && !isRemoteText(main)) return [];
  return tidy(
    (job.offices ?? []).flatMap((o) => {
      const name = o.name ?? "";
      let places = placesOf([name]);
      if (!places.length && o.location) places = placesOf([o.location]);
      const open = placeless || isRemoteText(name) || places.every((p) => p.city === null);
      return open ? places : [];
    }),
  );
}

/** Titles say "remote" in brackets or after a dash; "Distributed Systems" is not that. */
const REMOTE_TITLE = /(?:[-–—,|(/]\s*(?:fully[ -])?remote\b|\bremote\s*[)\-–—|])/i;

function toDraft(job: GreenhouseJob, board: Board): Draft | null {
  const department = (job.departments ?? []).map((d) => d.name ?? "").join(" ");
  if (!isTechRole(job.title, department)) return null;
  const main = job.location?.name ?? "";
  const remote = isRemoteText(main) || REMOTE_TITLE.test(job.title);
  return {
    source: "greenhouse",
    externalId: String(job.id),
    board: board.token,
    title: job.title,
    company: board.company,
    ...at(placesFor(job)),
    workplace: /hybrid/i.test(main) ? "hybrid" : remote ? "remote" : "unknown",
    language: job.language?.slice(0, 2).toLowerCase() || null,
    url: job.absolute_url,
    publishedAt: job.first_published ? new Date(job.first_published).toISOString() : null,
    // The API escapes the HTML itself, so decode once before parsing it.
    text: htmlToText(decodeHTML(job.content ?? "")),
  };
}

export async function fetchGreenhouse(http: FetchJson, board: Board) {
  const { jobs, meta } = responseSchema.parse(await http(greenhouseUrl(board.token)));
  const total = meta?.total ?? null;
  return toResult(
    {
      source: "greenhouse",
      board: board.token,
      apiTotal: total,
      fetched: jobs.length,
      complete: total === null || jobs.length >= total,
    },
    jobs.map((job) => toDraft(job, board)).filter((draft) => draft !== null),
  );
}
