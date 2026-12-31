"use client";

import { withRegion } from "@/components/region-href";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/button";
import { useRegion } from "@/components/use-region";
import { gqlFetch, GraphQLRequestError } from "@/graphql/client";
import type { Region as GraphQLRegion } from "@/graphql/generated/graphql";
import { CreateReportMutation } from "@/graphql/operations";
import { reportHref } from "./words";

function reason(error: Error) {
  if (error instanceof GraphQLRequestError) {
    if (error.code === "RATE_LIMITED") return "Too many reports just now. Try again later.";
    return error.message;
  }
  return "The report could not be made. Check the connection and try again.";
}

/** Freezes the stack's numbers as a report, for the region in the address, and goes there. */
export function ShareButton({ skills, className }: { skills: string[]; className?: string }) {
  const router = useRouter();
  const [region] = useRegion();
  const [leaving, startTransition] = useTransition();
  const create = useMutation({
    // the region's enum name, as the API spells it
    mutationFn: () =>
      gqlFetch(CreateReportMutation, {
        skills,
        region: region.toUpperCase().replace("-", "_") as GraphQLRegion,
      }),
    onSuccess: ({ createReport }) =>
      // the region stays in the address, so that the links of the page keep it
      startTransition(() =>
        router.push(withRegion(reportHref(createReport.id, region, region), region)),
      ),
  });
  const busy = create.isPending || leaving;
  const empty = skills.length === 0;
  return (
    <div className={className}>
      <Button
        // not `disabled`: that would drop the focus on the floor
        aria-disabled={busy || empty}
        onClick={() => !busy && !empty && create.mutate()}
        className="aria-disabled:opacity-50"
      >
        {busy ? "Making report" : "Share this result"}
      </Button>
      {create.isError && (
        <p role="alert" className="share-error mt-1 text-sm">
          {reason(create.error)}
        </p>
      )}
    </div>
  );
}
