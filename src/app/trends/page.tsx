import type { Metadata } from "next";
import { connection } from "next/server";
import { parseSource } from "@/components/trends/hn-model";
import { HnView } from "@/components/trends/hn-view";
import { parseSelection } from "@/components/trends/model";
import { TrendsView } from "@/components/trends/view";
import { metadataBase } from "@/lib/site-url";
import { listSkills } from "@/server/skills";
import { loadTrendsPage } from "./data";
import { loadHnPage } from "./hn-data";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const title = "Trends";
const DESCRIPTIONS = {
  hn:
    "The share of Hacker News “Who is hiring?” posts that name each technology, quarter by " +
    "quarter since 2016. The history of Swedish IT job ads is a second view.",
  sweden:
    "The share of Swedish IT job ads that name each technology, month by month from 2016 to 2026, " +
    "with the months where the source texts are incomplete marked.",
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const source = parseSource(await searchParams);
  const description = DESCRIPTIONS[source];
  const url = source === "hn" ? "/trends" : "/trends?data=sweden";
  return {
    metadataBase: metadataBase(),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "Stackgap", type: "website" },
  };
}

export default async function TrendsPage({ searchParams }: Props) {
  await connection();
  const [params, skills] = await Promise.all([searchParams, listSkills()]);
  const known = new Set(skills.map((s) => s.slug));
  const choose = (defaults: readonly string[]) => parseSelection(params, known, defaults).skills;
  if (parseSource(params) === "sweden") {
    return <TrendsView data={await loadTrendsPage(choose)} skills={skills} />;
  }
  return <HnView data={await loadHnPage(choose)} skills={skills} />;
}
