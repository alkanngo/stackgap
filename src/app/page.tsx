import type { Metadata } from "next";
import { OwnStackGuard } from "@/components/jobs/own-stack";
import { EmptyState } from "@/components/states";
import { fieldModel, summarize } from "@/field/summary";
import { getFieldPayload } from "@/server/field";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import { FieldData } from "./field-data";

export const dynamic = "force-dynamic";

const description =
  "Live job ads as dots. See which ones your skills cover, and what learning one more changes.";

export const metadata: Metadata = {
  title: { absolute: "Stackgap: how far your skills reach" },
  description,
  alternates: { canonical: "/" },
  openGraph: { title: "How far your skills reach", description, url: "/", type: "website" },
};

export default async function HomePage() {
  const payload = await getFieldPayload();
  if (payload.ids.length === 0) {
    return (
      <main>
        <EmptyState title="No ads yet">The first ingest has not run.</EmptyState>
      </main>
    );
  }
  const initial = summarize(payload, fieldModel(payload, EXAMPLE_SKILLS));
  // for a visitor whose stack is empty, until the dots are in: not the example's figures
  const bare = summarize(payload, fieldModel(payload, []));
  const names = payload.skills.map(({ slug, name }) => ({ slug, name }));
  return (
    // the figures above are the example's: they are not painted for a visitor with a stack
    <OwnStackGuard>
      <FieldData initial={initial} bare={bare} names={names} />
    </OwnStackGuard>
  );
}
