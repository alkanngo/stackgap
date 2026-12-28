/** Greenhouse job board API: one request returns every open job of a board. */
import { decodeHTML } from "entities";
import { z } from "zod";
import { cityOf, eligibility, isOutsideEurope, isPlaceless, isRemoteText } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { toResult, type Draft } from "./normalize";
import { isTechRole } from "./roles";
import type { Board } from "./boards";

const named = z.object({ name: z.string().nullish() });
const jobSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  absolute_url: z.string(),
  location: named.nullish(),
  offices: z.array(named).nullish(),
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

function toDraft(job: GreenhouseJob, board: Board): Draft | null {
  const department = (job.departments ?? []).map((d) => d.name ?? "").join(" ");
  if (!isTechRole(job.title, department)) return null;
  const main = job.location?.name ?? "";
  const remote = isRemoteText(main) || isRemoteText(job.title);
  // Offices list the other countries a remote role is open to ("Remote UK", offices UK, Spain),
  // but never widen a location outside Europe.
  const widen = (remote || isPlaceless(main)) && !isOutsideEurope(main);
  const offices = widen ? (job.offices ?? []).map((o) => o.name ?? "") : [];
  // The API escapes the HTML itself, so decode once before parsing it.
  const text = htmlToText(decodeHTML(job.content ?? ""));
  const place = eligibility({
    locations: [main, ...offices].filter(Boolean),
    remote,
    text: `${job.title}\n${text}`,
  });
  if (!place) return null;
  return {
    source: "greenhouse",
    externalId: String(job.id),
    board: board.token,
    title: job.title,
    company: board.company,
    city: cityOf(main),
    region: null,
    country: place.country,
    workplace: /hybrid/i.test(main) ? "hybrid" : remote ? "remote" : "unknown",
    language: job.language?.slice(0, 2).toLowerCase() || null,
    url: job.absolute_url,
    publishedAt: job.first_published ? new Date(job.first_published).toISOString() : null,
    text,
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
