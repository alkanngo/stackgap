/** Greenhouse job board API: one request returns every open job of a board. */
import { decodeHTML } from "entities";
import { z } from "zod";
import type { AdLocation } from "../contract";
import { isPlaceless, isRemoteText, placesOf, tidy } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { at, draftsOf, toResult, type Draft } from "./normalize";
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
  jobs: z.array(z.unknown()),
  meta: z.object({ total: z.number().int().nonnegative() }).nullish(),
});

export const greenhouseUrl = (board: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`;

/**
 * The places of a job. `location` wins when it names one. Offices count only when it names none,
 * and are read with the same place parser. For a bare "Remote" they are those that are themselves
 * remote or a whole country or area, which is where the job is said to be open to. Otherwise the
 * text says how one works ("Distributed; Hybrid") or cannot be read, and every office with a
 * country counts: a group of offices ("All offices", "EMEA") names none.
 */
function placesFor(job: GreenhouseJob): AdLocation[] {
  const main = job.location?.name?.trim() ?? "";
  const stated = placesOf([main]);
  if (stated.length) return stated;
  const bareRemote = !isPlaceless(main) && isRemoteText(main) && !HOW_ONE_WORKS.test(main);
  return tidy(
    (job.offices ?? []).flatMap((o) => {
      const name = o.name ?? "";
      let places = placesOf([name]);
      if (!places.length && o.location) places = placesOf([o.location]);
      if (!bareRemote) return places.filter((p) => p.country !== null);
      const open = isRemoteText(name) || places.every((p) => p.city === null);
      return open ? places : [];
    }),
  );
}

const HOW_ONE_WORKS = /hybrid|in[- ]office|on[- ]?site/i;

function toDraft(job: GreenhouseJob, board: Board): Draft | null {
  const department = (job.departments ?? []).map((d) => d.name ?? "").join(" ");
  if (!isTechRole(job.title, department)) return null;
  const main = job.location?.name ?? "";
  const remote = isRemoteText(main);
  return {
    source: "greenhouse",
    externalId: String(job.id),
    board: board.token,
    title: job.title,
    company: board.company,
    said: [job.location?.name],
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
  const { drafts, faults } = draftsOf(jobs, jobSchema, (job) => toDraft(job, board));
  return toResult(
    {
      source: "greenhouse",
      board: board.token,
      apiTotal: total,
      fetched: jobs.length,
      complete: total === null || jobs.length >= total,
    },
    drafts,
    faults,
  );
}
