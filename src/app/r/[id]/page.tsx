import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ReportView } from "@/components/report/report-view";
import { gain, headline, longDate, regionWords, reportHref } from "@/components/report/words";
import type { Region } from "@/contract";
import { parseRegion } from "@/lib/regions";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";

const load = cache(findReport);

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Without `?region=`, the region the report was made for. */
async function wanted({ searchParams }: Props): Promise<Region | undefined> {
  const { region } = await searchParams;
  return region === undefined ? undefined : parseRegion(region);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const report = await load((await props.params).id, await wanted(props));
  if (!report) return { title: "Report not found", robots: { index: false } };
  const title = headline(report.payload, report.region);
  const { before, after } = regionWords(report.region);
  const description = [
    gain(report),
    `Live ${before}job ads${after}, counted and frozen on ${longDate(report.createdAt)}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const url = reportHref(report.id, report.region, report.madeFor);
  // The picture of the same block; one address for each, so that no cache mixes them.
  const image = {
    url: url.replace(`/r/${report.id}`, `/r/${report.id}/opengraph-image`),
    width: 1200,
    height: 630,
    type: "image/png",
    alt: "A frozen Stackgap report: every scored ad as a dot, short of the line or over it",
  };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "article", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ReportPage(props: Props) {
  const report = await load((await props.params).id, await wanted(props));
  if (!report) notFound();
  return <ReportView report={report} />;
}
