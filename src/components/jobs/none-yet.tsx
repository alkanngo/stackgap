"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Button, buttonClass } from "@/components/button";
import { Metric } from "@/components/metric";
import { EmptyState } from "@/components/states";
import { noAdvice } from "@/lib/match/advice";
import { simulatorActions, useAppDispatch } from "@/simulator";
import { findNextStep } from "./next-step";
import { jobsHref, toFilter, type JobsParams } from "./params";

/**
 * The list is empty because the skills match none of the ads the other filters leave: it says so,
 * offers the step that changes it, and the way to the ads that come nearest.
 */
export function NoneYet({
  params,
  mine,
  apply,
}: {
  params: JobsParams;
  mine: string[];
  apply: (next: JobsParams) => void;
}) {
  const dispatch = useAppDispatch();
  const search = jobsHref(params).split("?")[1] ?? "";
  const step = useQuery({
    queryKey: ["next-step", search, mine],
    queryFn: () => findNextStep(search, mine),
  }).data;
  const filter = toFilter(params);
  /** Whether filters besides the match narrow the ads the step is taken from. */
  const filtered = [
    filter.region,
    filter.q,
    filter.sources,
    filter.workplace,
    filter.country,
    filter.skills,
  ].some(Boolean);
  const closest: JobsParams = { ...params, over: false, min: null, sort: "match" };
  return (
    <div data-empty>
      <EmptyState
        title="You match none yet"
        action={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {step && step.skills.length > 0 && (
              <Button
                onClick={() =>
                  dispatch(simulatorActions.addAll(step.skills.map((skill) => skill.slug)))
                }
              >
                Add {step.skills.map((skill) => skill.name).join(" and ")}
              </Button>
            )}
            <Link
              href={jobsHref(closest)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                apply(closest);
              }}
              className={buttonClass("outline")}
            >
              Show the closest ads
            </Link>
          </div>
        }
      >
        {step && step.skills.length > 0 && (
          <>
            With {step.skills.length === 1 ? "one more skill" : "these two"},{" "}
            <Metric
              id="jobs.count"
              params={{
                ...filter,
                mySkills: [...mine, ...step.skills.map((skill) => skill.slug)],
              }}
              value={step.ads}
            />{" "}
            {step.ads === 1 ? "ad" : "ads"} would {filter.over ? "match" : "be listed"}
            {filtered && " under these filters"}. The step is chosen by ads naming four skills or
            more.
          </>
        )}
        {step?.skills.length === 0 && (
          <span data-number-source="skill names">
            {filtered && "Under these filters: "}
            {noAdvice(step.mine)}
          </span>
        )}
      </EmptyState>
    </div>
  );
}
