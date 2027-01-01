/** Lever Postings API: one request returns every published posting of a company. */
import { z } from "zod";
import { countryByName, isRemoteText, placesOf, type Location } from "./geo";
import { htmlToText } from "./html";
import type { FetchJson } from "./http";
import { at, draftsOf, toResult, type Draft } from "./normalize";
import { isTechRole } from "./roles";
import type { Board } from "./boards";

const postingSchema = z.object({
  id: z.string(),
  /** The title. */
  text: z.string(),
  hostedUrl: z.string(),
  /** Milliseconds since the epoch. */
  createdAt: z.number().nullish(),
  categories: z
    .object({
      team: z.string().nullish(),
      department: z.string().nullish(),
      location: z.string().nullish(),
      commitment: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
    })
    .nullish(),
  /** ISO 3166-1 alpha-2 of the main location. */
  country: z.string().nullish(),
  workplaceType: z.string().nullish(),
  description: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additional: z.string().nullish(),
});
export type LeverPosting = z.infer<typeof postingSchema>;

const responseSchema = z.array(z.unknown());

export const leverUrl = (board: string) =>
  `https://api.lever.co/v0/postings/${encodeURIComponent(board)}?mode=json`;

/** The description, then each list under its heading, where the requirements are, then the rest. */
export function leverText(job: LeverPosting): string {
  const lists = (job.lists ?? []).map(({ text, content }) => {
    const heading = text?.replace(/\s+/g, " ").trim();
    const items = htmlToText(`<ul>${content ?? ""}</ul>`);
    return [heading ? `## ${heading}` : "", items].filter(Boolean).join("\n");
  });
  return [
    htmlToText(job.description ?? "") || (job.descriptionPlain ?? ""),
    ...lists,
    htmlToText(job.additional ?? ""),
  ]
    .filter(Boolean)
    .join("\n");
}

function workplaceOf(job: LeverPosting): Draft["workplace"] {
  switch (job.workplaceType?.toLowerCase().replace(/[^a-z]/g, "")) {
    case "remote":
      return "remote";
    case "hybrid":
      return "hybrid";
    case "onsite":
      return "onsite";
    default:
      return isRemoteText(job.categories?.location ?? "") ? "remote" : "unknown";
  }
}

function toDraft(job: LeverPosting, board: Board): Draft | null {
  const { location, allLocations, department, team } = job.categories ?? {};
  if (!isTechRole(job.text, `${department ?? ""} ${team ?? ""}`)) return null;
  const names = [...new Set([location, ...(allLocations ?? [])].filter(Boolean))] as string[];
  const country = countryByName(job.country);
  const locations: Location[] = names.map((name, i) => ({ name, country: i ? null : country }));
  if (!names.length && country) locations.push({ name: "", country });
  return {
    source: "lever",
    externalId: job.id,
    board: board.token,
    title: job.text,
    company: board.company,
    said: names,
    ...at(placesOf(locations)),
    workplace: workplaceOf(job),
    url: job.hostedUrl,
    publishedAt: job.createdAt ? new Date(job.createdAt).toISOString() : null,
    text: leverText(job),
  };
}

export async function fetchLever(http: FetchJson, board: Board) {
  const jobs = responseSchema.parse(await http(leverUrl(board.token)));
  const { drafts, faults } = draftsOf(jobs, postingSchema, (job) => toDraft(job, board));
  return toResult(
    {
      source: "lever",
      board: board.token,
      apiTotal: null,
      fetched: jobs.length,
      complete: true,
    },
    drafts,
    faults,
  );
}
