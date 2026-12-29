"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useStore } from "react-redux";
import { Button } from "@/components/button";
import { FieldExplorer } from "@/components/field-view/field-explorer";
import type { FieldPayload } from "@/contract";
import { fieldModel, type FieldSummary, type SkillName } from "@/field/summary";
import { selectIsExample, selectSkillSet, useAppSelector, type RootState } from "@/simulator";

async function fetchField({ signal }: { signal: AbortSignal }) {
  const response = await fetch("/api/field", { signal });
  if (!response.ok) throw new Error(`/api/field answered ${response.status}`);
  // our own endpoint, built from the same type: validating thousands of ads again would only
  // hold up the first paint of the dots
  return (await response.json()) as FieldPayload;
}

/** The Field with its data: the server's summary first, the dots when they arrive. */
export function FieldData({
  initial,
  bare,
  names,
}: {
  initial: FieldSummary;
  /** The same for no skills at all. */
  bare: FieldSummary;
  names: SkillName[];
}) {
  const store = useStore<RootState>();
  const isExample = useAppSelector(selectIsExample);
  const load = useCallback(
    async (context: { signal: AbortSignal }) => {
      const payload = await fetchField(context);
      // scoring every ad gets a task of its own, ahead of the render that shows the result
      await new Promise((done) => setTimeout(done));
      fieldModel(payload, selectSkillSet(store.getState()));
      return payload;
    },
    [store],
  );
  const field = useQuery({ queryKey: ["field"], queryFn: load });
  return (
    <FieldExplorer
      payload={field.data}
      initial={initial}
      bare={bare}
      names={names}
      failed={
        field.isError && !field.data ? (
          <>
            <p className="font-bold">The dots could not be loaded.</p>
            {isExample && (
              <p className="text-sm text-ink-2">The counts above are for the example skills.</p>
            )}
            <Button className="mt-2" onClick={() => void field.refetch()}>
              Try again
            </Button>
          </>
        ) : null
      }
    />
  );
}
