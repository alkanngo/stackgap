"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/button";
import { FieldExplorer } from "@/components/field-view/field-explorer";
import { fieldPayloadSchema } from "@/contract";
import type { FieldSummary, SkillName } from "@/field/summary";

async function fetchField({ signal }: { signal: AbortSignal }) {
  const response = await fetch("/api/field", { signal });
  if (!response.ok) throw new Error(`/api/field answered ${response.status}`);
  return fieldPayloadSchema.parse(await response.json());
}

/** The Field with its data: the server's summary first, the dots when they arrive. */
export function FieldData({ initial, names }: { initial: FieldSummary; names: SkillName[] }) {
  const field = useQuery({ queryKey: ["field"], queryFn: fetchField });
  return (
    <FieldExplorer
      payload={field.data}
      initial={initial}
      names={names}
      failed={
        field.isError && !field.data ? (
          <>
            <p className="font-bold">The dots could not be loaded.</p>
            <p className="text-sm text-ink-2">The counts above are for the example skills.</p>
            <Button className="mt-2" onClick={() => void field.refetch()}>
              Try again
            </Button>
          </>
        ) : null
      }
    />
  );
}
