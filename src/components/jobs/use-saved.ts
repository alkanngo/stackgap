"use client";

import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { gqlFetch, GraphQLRequestError } from "@/graphql/client";
import { SaveJobMutation, SavedJobsQuery, UnsaveJobMutation } from "@/graphql/operations";
import { fromGraphQL, type JobRow } from "./model";

export const SAVED_KEY = ["saved-jobs"] as const;
const SAVE_KEY = ["save-job"] as const;

/** The visitor's saved jobs. The server's read seeds the cache; later the cache wins. */
export function useSavedJobs(initial: JobRow[]) {
  return useQuery({
    queryKey: SAVED_KEY,
    queryFn: async ({ signal }) =>
      (await gqlFetch(SavedJobsQuery, {}, { signal })).savedJobs.map(fromGraphQL),
    initialData: initial,
    gcTime: Infinity,
  });
}

export function saveFailure(error: unknown, saving: boolean): string {
  const what = saving ? "Not saved." : "Still saved: it was not removed.";
  if (error instanceof GraphQLRequestError) {
    if (error.retryAfter) return `${what} Too many requests; try again in a minute.`;
    if (error.code === "BAD_USER_INPUT") return `${what} ${error.message}`;
  }
  return `${what} The server did not answer. Try again.`;
}

/** Saves and unsaves with the answer shown at once, and taken back if the server says no. */
export function useToggleSave(job: JobRow, initial: JobRow[]) {
  const client = useQueryClient();
  const saved = useSavedJobs(initial).data.some((j) => j.id === job.id);
  const put = (save: boolean) =>
    client.setQueryData<JobRow[]>(SAVED_KEY, (rows = []) => {
      const rest = rows.filter((j) => j.id !== job.id);
      return save ? [job, ...rest] : rest;
    });
  const mutation = useMutation({
    mutationKey: [...SAVE_KEY, job.id],
    // One job's saves run in the order they were pressed.
    scope: { id: job.id },
    mutationFn: async (save: boolean) => {
      if (save) await gqlFetch(SaveJobMutation, { id: job.id });
      else await gqlFetch(UnsaveJobMutation, { id: job.id });
    },
    onMutate: async (save) => {
      await client.cancelQueries({ queryKey: SAVED_KEY });
      put(save);
    },
    onError: (_error, save) => put(!save),
    onSettled: () => {
      if (client.isMutating({ mutationKey: SAVE_KEY }) === 1) {
        // Not awaited: the answer to this save must not wait for the list.
        void client.invalidateQueries({ queryKey: SAVED_KEY });
      }
    },
  });
  const pending = useMutationState({
    filters: { mutationKey: [...SAVE_KEY, job.id], status: "pending" },
  }).length;
  return {
    saved,
    pending: pending > 0,
    toggle: () => mutation.mutate(!saved),
    failure: mutation.isError ? saveFailure(mutation.error, mutation.variables) : null,
  };
}
