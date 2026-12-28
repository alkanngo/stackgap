/** Ashby posting API: one request returns every listed job of a board. */
import { z } from "zod";
import { cityOf, eligibility, isRemoteText } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { toResult, type Draft } from "./normalize";
import { isTechRole } from "./roles";
import type { Board } from "./boards";

const address = z
  .object({
    postalAddress: z
      .object({
        addressCountry: z.string().nullish(),
        addressLocality: z.string().nullish(),
        addressRegion: z.string().nullish(),
      })
      .nullish(),
  })
  .nullish();

const jobSchema = z.object({
  id: z.string(),
  title: z.string(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  location: z.string().nullish(),
  secondaryLocations: z.array(z.object({ location: z.string().nullish(), address })).nullish(),
  address,
  publishedAt: z.string().nullish(),
  isListed: z.boolean().nullish(),
  /** `isRemote` is deliberately not read: it is also true for hybrid and office roles. */
  workplaceType: z.string().nullish(),
  jobUrl: z.string(),
  descriptionHtml: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
});
export type AshbyJob = z.infer<typeof jobSchema>;

const responseSchema = z.object({ jobs: z.array(jobSchema) });

export const ashbyUrl = (board: string) =>
  `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}`;

function workplaceOf(job: AshbyJob): Draft["workplace"] {
  switch (job.workplaceType?.toLowerCase()) {
    case "remote":
      return "remote";
    case "hybrid":
      return "hybrid";
    case "onsite":
      return "onsite";
    default:
      return isRemoteText(job.location ?? "") ? "remote" : "unknown";
  }
}

function toDraft(job: AshbyJob, board: Board): Draft | null {
  if (job.isListed === false) return null;
  if (!isTechRole(job.title, `${job.department ?? ""} ${job.team ?? ""}`)) return null;
  const workplace = workplaceOf(job);
  const postal = job.address?.postalAddress;
  const locations = [
    job.location,
    postal?.addressCountry,
    ...(job.secondaryLocations ?? []).flatMap((s) => [
      s.location,
      s.address?.postalAddress?.addressCountry,
    ]),
  ].filter((value): value is string => !!value);
  const text = htmlToText(job.descriptionHtml ?? "") || (job.descriptionPlain ?? "");
  const place = eligibility({
    locations,
    remote: workplace === "remote",
    text: `${job.title}\n${text}`,
  });
  if (!place) return null;
  return {
    source: "ashby",
    externalId: job.id,
    board: board.token,
    title: job.title,
    company: board.company,
    city: postal?.addressLocality || cityOf(job.location ?? ""),
    region: postal?.addressRegion || null,
    country: place.country,
    workplace,
    url: job.jobUrl,
    publishedAt: job.publishedAt ? new Date(job.publishedAt).toISOString() : null,
    text,
  };
}

export async function fetchAshby(http: FetchJson, board: Board) {
  const { jobs } = responseSchema.parse(await http(ashbyUrl(board.token)));
  return toResult(
    {
      source: "ashby",
      board: board.token,
      apiTotal: null,
      fetched: jobs.length,
      complete: true,
    },
    jobs.map((job) => toDraft(job, board)).filter((draft) => draft !== null),
  );
}
