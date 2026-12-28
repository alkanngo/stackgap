import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { formatCount } from "@/components/metric";
import { longDate, ReportView } from "@/components/report/report-view";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";

const load = cache(findReport);

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await load((await params).id);
  if (!report) return { title: "Report not found", robots: { index: false } };
  const { counts, skills } = report.payload;
  const title = `${formatCount(counts.over)} ads over the line`;
  const description = `Frozen on ${longDate(report.createdAt)}: the live job ads covered by ${skills
    .map((s) => s.name)
    .join(", ")}.`;
  const url = `/r/${report.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ReportPage({ params }: Props) {
  const report = await load((await params).id);
  if (!report) notFound();
  return <ReportView report={report} />;
}
