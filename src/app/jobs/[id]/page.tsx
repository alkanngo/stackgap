import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JobDetail } from "@/components/jobs/job-detail";
import { jobPath, placeOf, SOURCE_NAMES } from "@/components/jobs/model";
import { loadSaved } from "@/components/jobs/server";
import { metadataBase } from "@/lib/site-url";
import { findJob, findJobSkills } from "@/server/jobs";
import { listSkills } from "@/server/skills";

type Props = { params: Promise<{ id: string }> };

/** The segment arrives percent-encoded ("greenhouse%3A123"). */
const load = cache(async (segment: string) => {
  let id: string;
  try {
    id = decodeURIComponent(segment);
  } catch {
    return null;
  }
  // PostgreSQL refuses a NUL byte, and no ad id is this long.
  if (id.length > 200 || id.includes("\0")) return null;
  const job = await findJob(id);
  if (!job) return null;
  return { ...job, skills: (await findJobSkills([id])).get(id) ?? [] };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = await load((await params).id);
  if (!job) return { title: "No such job" };
  const title = `${job.title} at ${job.company}`;
  const asks = job.skills.map((s) => s.name).join(", ");
  const description = [
    `${job.closedAt ? "Removed" : "Live"} ad from ${SOURCE_NAMES[job.source]}`,
    placeOf(job),
    asks && `Asks for ${asks}`,
  ]
    .filter(Boolean)
    .join(". ")
    .slice(0, 200);
  const url = jobPath(job.id);
  return {
    metadataBase: metadataBase(),
    title,
    description,
    alternates: { canonical: url },
    // A company board's own page should be the one a search finds; Platsbanken's ads stay findable.
    robots: job.closedAt || job.source !== "platsbanken" ? { index: false } : undefined,
    openGraph: { title, description, url, siteName: "Stackgap", type: "article" },
  };
}

export default async function JobPage({ params }: Props) {
  const [job, saved, skills] = await Promise.all([
    load((await params).id),
    loadSaved(),
    listSkills(),
  ]);
  if (!job) notFound();
  return (
    <JobDetail
      skills={skills}
      job={{
        id: job.id,
        source: job.source,
        title: job.title,
        company: job.company,
        locations: job.locations,
        workplace: job.workplace,
        url: job.url,
        language: job.language,
        publishedAt: job.publishedAt,
        firstSeenAt: job.firstSeenAt,
        lastSeenAt: job.lastSeenAt,
        closedAt: job.closedAt,
        skills: job.skills.map(({ slug, name, requirement, snippet }) => ({
          slug,
          name,
          requirement,
          snippet,
        })),
      }}
      saved={saved}
    />
  );
}
