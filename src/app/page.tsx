import type { Metadata } from "next";
import { preload } from "react-dom";
import { OwnStackGuard } from "@/components/jobs/own-stack";
import { EmptyState } from "@/components/states";
import { payloadForRegion } from "@/field/region";
import { fieldModel, summarize } from "@/field/summary";
import { parseRegion } from "@/lib/regions";
import { getFieldPayload } from "@/server/field";
import { getRegionInfo } from "@/server/regions";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import { FieldData } from "./field-data";

export const dynamic = "force-dynamic";

const description =
  "See which live tech job ads your CV matches, and what to learn next. " +
  "Your CV never leaves your browser.";

export const metadata: Metadata = {
  title: { absolute: "Stackgap: see which tech jobs your CV matches" },
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title: "See which tech jobs your CV matches, and what to learn next",
    description,
    url: "/",
    type: "website",
  },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function HomePage({ searchParams }: Props) {
  const region = parseRegion((await searchParams).region);
  // the dots' data is asked for with the page, not once its scripts have run
  preload("/api/field", { as: "fetch", crossOrigin: "anonymous" });
  const [all, regions] = await Promise.all([getFieldPayload(), getRegionInfo()]);
  if (all.ids.length === 0) {
    return (
      <main>
        <EmptyState title="No ads yet">The first ingest has not run.</EmptyState>
      </main>
    );
  }
  const payload = payloadForRegion(all, region);
  const initial = summarize(payload, fieldModel(payload, EXAMPLE_SKILLS));
  // for a visitor whose stack is empty, until the dots are in: not the example's figures
  const bare = summarize(payload, fieldModel(payload, []));
  const names = payload.skills.map(({ slug, name }) => ({ slug, name }));
  return (
    // the figures above are the example's: they are not painted for a visitor with a stack
    <OwnStackGuard>
      <FieldData
        initial={initial}
        bare={bare}
        names={names}
        regions={regions}
        serverRegion={region}
      />
    </OwnStackGuard>
  );
}
