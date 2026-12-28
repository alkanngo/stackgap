import type { Metadata } from "next";
import { connection } from "next/server";
import { parseSelection } from "@/components/trends/model";
import { TrendsView } from "@/components/trends/view";
import { metadataBase } from "@/lib/site-url";
import { listSkills } from "@/server/skills";
import { loadTrendsPage } from "./data";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const title = "Trends";
const description =
  "The share of Swedish IT job ads that name each technology, month by month from 2016 to 2026, " +
  "with the months where the source texts are incomplete marked.";

export const metadata: Metadata = {
  metadataBase: metadataBase(),
  title,
  description,
  alternates: { canonical: "/trends" },
  openGraph: { title, description, url: "/trends", siteName: "Stackgap", type: "website" },
};

export default async function TrendsPage({ searchParams }: Props) {
  await connection();
  const [params, skills] = await Promise.all([searchParams, listSkills()]);
  const known = new Set(skills.map((s) => s.slug));
  const data = await loadTrendsPage((defaults) => parseSelection(params, known, defaults).skills);
  return <TrendsView data={data} skills={skills} />;
}
