import type { Metadata } from "next";
import { JobsView } from "@/components/jobs/jobs-view";
import { parseParams, toSearch } from "@/components/jobs/params";
import { listCountries, loadList, loadSaved } from "@/components/jobs/server";
import { metadataBase } from "@/lib/site-url";
import { getRegionInfo } from "@/server/regions";
import { listSkills } from "@/server/skills";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const description =
  "Live tech job ads, each drawn against the 70% line with your skills. Filter, save and open the original ad.";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = parseParams(await searchParams);
  const saved = params.view === "saved";
  const title = saved ? "Saved jobs" : "Jobs";
  return {
    metadataBase: metadataBase(),
    title,
    description,
    // Filtered views are the same page to a search engine; the saved list is personal.
    alternates: { canonical: "/jobs" },
    robots: saved ? { index: false } : undefined,
    openGraph: { title, description, url: "/jobs", siteName: "Stackgap", type: "website" },
  };
}

export default async function JobsPage({ searchParams }: Props) {
  const params = parseParams(await searchParams);
  const all = { ...params, view: "all" as const };
  const [list, saved, skills, countries, regions] = await Promise.all([
    loadList(all),
    loadSaved(),
    listSkills(params.region),
    listCountries(params.region),
    getRegionInfo(),
  ]);
  // No Suspense boundary: the whole page must hydrate before the saved stack is read.
  return (
    <JobsView
      initial={{ search: toSearch(all), ...list }}
      regions={regions}
      saved={saved}
      skills={skills.filter((s) => s.ads > 0).sort((a, b) => a.name.localeCompare(b.name, "en"))}
      countries={countries}
    />
  );
}
