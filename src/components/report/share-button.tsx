"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/button";
import { gqlFetch, GraphQLRequestError } from "@/graphql/client";
import { CreateReportMutation } from "@/graphql/operations";

function reason(error: Error) {
  if (error instanceof GraphQLRequestError) {
    if (error.code === "RATE_LIMITED") return "Too many reports just now. Try again later.";
    return error.message;
  }
  return "The report could not be made. Check the connection and try again.";
}

/** Freezes the stack's numbers as a report and goes there. */
export function ShareButton({ skills, className }: { skills: string[]; className?: string }) {
  const router = useRouter();
  const [leaving, startTransition] = useTransition();
  const create = useMutation({
    mutationFn: () => gqlFetch(CreateReportMutation, { skills }),
    onSuccess: ({ createReport }) => startTransition(() => router.push(`/r/${createReport.id}`)),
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
        {busy ? (
          "Making report"
        ) : (
          // one line beside the line of a phone; the name stays whole
          <span className="whitespace-nowrap">
            Share<span className="max-sm:sr-only"> as report</span>
          </span>
        )}
      </Button>
      {create.isError && (
        <p role="alert" className="mt-1 text-sm">
          {reason(create.error)}
        </p>
      )}
    </div>
  );
}
