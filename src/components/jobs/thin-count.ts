"use server";

import { findJobs } from "@/server/jobs";
import { parseParams, toFilter } from "./params";

/**
 * How many matching ads name too few skills to stand with the others, under the filters of
 * `search`: the count on the second head of the best order.
 */
export async function countThinMatches(search: string, mySkills: string[]): Promise<number> {
  const params = parseParams(new URLSearchParams(String(search)));
  const filter = { ...toFilter(params), over: true, thin: true };
  const { totalCount } = await findJobs({ filter, mySkills, first: 0 });
  return totalCount;
}
