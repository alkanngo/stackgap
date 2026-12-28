import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ReportView } from "@/components/report/report-view";
import { gain, headline, longDate } from "@/components/report/words";
import { findReport } from "@/server/reports";

export const dynamic = "force-dynamic";

const load = cache(findReport);

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await load((await params).id);
  if (!report) return { title: "Report not found", robots: { index: false } };
  const title = headline(report.payload);
  const description = [
    gain(report.payload),
    `Live job ads, counted and frozen on ${longDate(report.createdAt)}.`,
  ]
    .filter(Boolean)
    .join(" ");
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
