import type { Metadata } from "next";
import { connection } from "next/server";
import { parseSelection } from "@/components/trends/model";
import { TrendsView } from "@/components/trends/view";
import { listSkills } from "@/server/skills";
import { loadTrendsPage } from "./data";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const title = "Trends";
const description =
  "The share of Swedish IT job ads that name each technology, month by month from 2016 to 2026, " +
  "with the months where the source texts are incomplete marked.";

function siteUrl(): URL {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000");
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title,
  description,
  alternates: { canonical: "/trends" },
  openGraph: { title, description, url: "/trends", siteName: "Stackgap", type: "website" },
};

export default async function TrendsPage({ searchParams }: Props) {
  await connection();
  const [params, skills] = await Promise.all([searchParams, listSkills()]);
  const selection = parseSelection(params, new Set(skills.map((s) => s.slug)));
  const data = await loadTrendsPage(selection.skills);
  return <TrendsView data={data} skills={skills} />;
}
