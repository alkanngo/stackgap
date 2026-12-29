"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { plural } from "@/lib/plural";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { headingsFor } from "@/lib/match";
import { Button } from "@/components/button";
import { PAGE_TITLE } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import type { Skill } from "@/contract";
import { gqlFetch } from "@/graphql/client";
import type { JobFilter, JobSort } from "@/graphql/generated/graphql";
import { JobsQuery } from "@/graphql/operations";
import { selectHydrated, selectSkills, useAppSelector, useUndoRedoShortcuts } from "@/simulator";
import { Basis, isExampleStack } from "./basis";
import { FilterForm } from "./filter-form";
import { JobRowItem } from "./job-row";
import { Metric } from "@/components/metric";
import { copiesIn, fromGraphQL, matchOf, type Counts, type JobRow, type JobsPage } from "./model";
import { useRestorePlace } from "./place";
import {
  dependsOnSkills,
  jobsHref,
  parseParams,
  toFilter,
  toSearch,
  type JobsParams,
} from "./params";
import { JobCountsQuery } from "./queries";
import { SaveNote } from "./save-note";
import { RULE, SavedList } from "./saved-list";
import { useSavedJobs } from "./use-saved";

const PAGE_SIZE = 20;

export type JobsViewProps = {
  /** The first page as the server read it, for the filters in `search`. */
  initial: { search: string; page: JobsPage; counts: Counts } | null;
  saved: JobRow[];
  skills: Skill[];
  countries: string[];
};

/** The same filter as the server's, with GraphQL's upper-case enum names. */
function toGraphQLFilter(p: JobsParams): JobFilter {
  const filter = toFilter(p);
  return {
    ...filter,
    sources: filter.sources?.map((s) => s.toUpperCase()),
    workplace: filter.workplace?.map((w) => w.toUpperCase()),
  } as JobFilter;
}

const listKey = (p: JobsParams) => toSearch({ ...p, view: "all" });
const sorted = (skills: readonly string[]) => [...skills].sort();

/** The address changes without a new page from the server; the list asks the API itself. */
function apply(next: JobsParams) {
  window.history.pushState(null, "", jobsHref(next));
}

export function JobsView({ initial, saved, skills, countries }: JobsViewProps) {
  useUndoRedoShortcuts();
  const search = useSearchParams();
  const params = useMemo(() => parseParams(new URLSearchParams(search)), [search]);
  const stack = useAppSelector(selectSkills);
  const hydrated = useAppSelector(selectHydrated);
  const mine = useMemo(() => sorted(stack), [stack]);
  const mineSet = useMemo(() => new Set(mine), [mine]);
  const savedRows = useSavedJobs(saved).data;
  const savedView = params.view === "saved";

  return (
    // The saved view ends: its rule ends with the last row, not with the page.
    <main data-own-line={savedView || undefined}>
      <Header
        params={params}
        initial={initial}
        mine={mine}
        savedRows={savedRows}
        hydrated={hydrated}
      />
      {savedView ? (
        <SavedList initial={saved} mine={mineSet} />
      ) : (
        <>
          <FilterForm params={params} skills={skills} countries={countries} apply={apply} />
          <div className="split max-sm:block max-sm:bg-surface sm:py-1.5">
            <div className="short-side max-sm:pr-0">
              <Basis />
            </div>
            {/* What the query does with equal matches: see src/server/jobs.ts. On a phone the
                list's headings show it, and the words are for screen readers. */}
            <p
              data-order
              className={`over-side self-center text-xs text-ink-3 max-sm:pl-0 ${
                params.sort === "match" ? "max-sm:sr-only" : "max-sm:pb-1"
              }`}
            >
              {params.sort === "match"
                ? "Over the line, then most of your skills, match, newest"
                : "Newest first"}
            </p>
          </div>
          <List params={params} initial={initial} mine={mine} mineSet={mineSet} saved={saved} />
        </>
      )}
    </main>
  );
}

function useCounts(params: JobsParams, initial: JobsViewProps["initial"], mine: string[]) {
  const filter = toGraphQLFilter(params);
  const seeded = initial?.search === listKey(params) && isExampleStack(mine);
  return useQuery({
    queryKey: ["job-counts", toSearch({ ...params, view: "all", sort: "match" }), mine],
    queryFn: async ({ signal }) => {
      const data = await gqlFetch(
        JobCountsQuery,
        {
          filter,
          overFilter: { ...filter, over: true },
          shortFilter: { ...filter, over: false },
          mySkills: mine,
        },
        { signal },
      );
      return {
        all: data.all.totalCount,
        over: data.over.totalCount,
        short: data.short.totalCount,
        mine,
        params,
      };
    },
    initialData: seeded ? { ...initial.counts, mine, params } : undefined,
    placeholderData: keepPreviousData,
  });
}

/** How many ads pass, split at the line, in the same voice as the Field. */
function Header({
  params,
  initial,
  mine,
  savedRows,
  hydrated,
}: {
  params: JobsParams;
  initial: JobsViewProps["initial"];
  mine: string[];
  savedRows: JobRow[];
  hydrated: boolean;
}) {
  const counts = useCounts(params, initial, mine);
  // Numbers for another stack are not shown, not even dimmed.
  const data = counts.data?.mine.join() === mine.join() ? counts.data : undefined;
  const countParams = (over?: boolean) => {
    const filter = toFilter(data!.params);
    return { ...filter, over: over ?? filter.over, mySkills: data!.mine };
  };
  const tab = (view: "all" | "saved", label: React.ReactNode) => (
    <li>
      <Link
        href={jobsHref({ ...params, view })}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          apply({ ...params, view });
        }}
        aria-current={params.view === view ? "page" : undefined}
        className="flex min-h-11 items-center pr-4 text-sm font-semibold text-ink-3 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
      >
        <span>{label}</span>
      </Link>
    </li>
  );
  const big = "narrow text-xl font-bold";
  // A figure and its words: stacked on a phone, on one line beside the title from there up.
  const figure = "flex flex-col sm:min-h-11 sm:flex-row sm:items-baseline sm:gap-x-2";
  const label = "text-sm font-semibold";
  const savedCount = savedRows.length;
  const mineSet = new Set(mine);
  const savedMatches = savedRows.map((job) => matchOf(job.skills, mineSet));
  const savedOver = savedMatches.filter((m) => m.over).length;
  const savedUnscored = savedMatches.filter((m) => m.percent === null).length;
  return (
    <div
      className={`split items-end pt-2 pb-1 sm:pt-3 sm:pb-2 md:pt-5 ${
        params.view === "saved" && savedCount > 0 ? RULE : ""
      }`}
    >
      <div className="short-side flex flex-col sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-x-6">
        <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-5">
          <h1 className={PAGE_TITLE}>{params.view === "saved" ? "Saved jobs" : "Jobs"}</h1>
          <nav aria-label="Lists">
            <ul className="flex max-sm:[&_li:last-child_a]:pr-0">
              {tab("all", "All live ads")}
              {tab(
                "saved",
                <>
                  Saved{" "}
                  <span data-match data-number-source="your saved ads">
                    ({savedCount})
                  </span>
                </>,
              )}
            </ul>
          </nav>
        </div>
        {params.view === "saved" && savedCount > 0 && (
          <p data-match className={`${figure} items-end text-right text-ink-2 sm:justify-end`}>
            <span className={big} data-number-source="your saved ads">
              {savedCount - savedOver - savedUnscored}
            </span>
            <span className={label}>saved, short of the line</span>
            {savedUnscored > 0 && (
              <span className="text-sm text-ink-3" data-number-source="your saved ads">
                {savedUnscored} more without a score
              </span>
            )}
          </p>
        )}
        {params.view === "all" && (
          <p data-match className={`${figure} items-end text-right text-ink-2`}>
            {data ? (
              <Metric
                id="jobs.count"
                params={countParams(false)}
                value={data.short}
                className={data.params.over ? `${big} text-ink-3` : big}
              />
            ) : (
              <span aria-hidden="true" className={`${big} text-hairline`}>
                –
              </span>
            )}
            <span className={label}>
              {data?.params.over
                ? `short ${plural(data.short, "one", "ones")} hidden`
                : `${plural(data?.short ?? 0, "ad", "ads")} short of the line`}
            </span>
          </p>
        )}
      </div>
      {params.view === "all" && (
        <p data-match className={`over-side ${figure} items-start text-over`}>
          {data ? (
            <Metric id="jobs.count" params={countParams(true)} value={data.over} className={big} />
          ) : (
            <span aria-hidden="true" className={big}>
              –
            </span>
          )}
          <span className={label}>
            <span className="max-md:sr-only">{plural(data?.over ?? 0, "ad", "ads")} </span>over the
            line
          </span>
        </p>
      )}
      {params.view === "saved" && savedCount > 0 && (
        <p data-match className={`over-side ${figure} items-start text-over`}>
          <span className={big} data-number-source="your saved ads">
            {savedOver}
          </span>
          <span className={label}>
            <span className="max-md:sr-only">saved, </span>over the line
          </span>
        </p>
      )}
      <p role="status" className="sr-only">
        {hydrated && data && params.view === "all" && (
          <>
            <Metric id="jobs.count" params={countParams()} value={data.all} />{" "}
            {plural(data.all, "ad matches", "ads match")} the filters,{" "}
            <Metric id="jobs.count" params={countParams(true)} value={data.over} /> over the line.
          </>
        )}
      </p>
    </div>
  );
}

/** A page, and what it was ordered by, which the headings must be read with. */
type OrderedPage = JobsPage & { by: { sort: string; mine: readonly string[] } };

function List({
  params,
  initial,
  mine,
  mineSet,
  saved,
}: {
  params: JobsParams;
  initial: JobsViewProps["initial"];
  mine: string[];
  mineSet: ReadonlySet<string>;
  saved: JobRow[];
}) {
  const key = listKey(params);
  const uses = dependsOnSkills(params);
  const seeded = initial?.search === key && (!uses || isExampleStack(mine));
  const query = useInfiniteQuery({
    queryKey: ["jobs", key, uses ? mine : null],
    queryFn: async ({ pageParam, signal }): Promise<OrderedPage> => {
      const { jobs } = await gqlFetch(
        JobsQuery,
        {
          filter: toGraphQLFilter(params),
          sort: (params.sort === "match" ? "MATCH" : "NEWEST") as JobSort,
          mySkills: mine,
          first: PAGE_SIZE,
          after: pageParam,
        },
        { signal },
      );
      return {
        by: { sort: params.sort, mine },
        jobs: jobs.edges.map((e) => fromGraphQL(e.node)),
        total: jobs.totalCount,
        endCursor: jobs.pageInfo.endCursor ?? null,
        hasNextPage: jobs.pageInfo.hasNextPage,
      };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasNextPage ? last.endCursor : undefined),
    initialData: seeded
      ? {
          pages: [{ ...initial.page, by: { sort: params.sort, mine } }],
          pageParams: [null] as (string | null)[],
        }
      : undefined,
    placeholderData: keepPreviousData,
    // Keeps the loaded pages while an ad is open, so that "back" lands where you were.
    gcTime: 30 * 60_000,
    staleTime: 5 * 60_000,
  });

  const jobs = useMemo(() => {
    // A new ingest between two pages can repeat an ad: keep the first.
    const byId = new Map<string, JobRow>();
    for (const page of query.data?.pages ?? []) {
      for (const job of page.jobs) if (!byId.has(job.id)) byId.set(job.id, job);
    }
    return [...byId.values()];
  }, [query.data]);
  const copies = useMemo(() => copiesIn(jobs), [jobs]);
  // While a new list loads, the old rows keep the headings of their own order.
  const by = query.data?.pages[0]?.by;
  const headings = useMemo(() => {
    if (by?.sort !== "match") return [];
    const ranked = new Set(by.mine);
    return headingsFor(
      jobs.map((job) => ({
        ...matchOf(job.skills, ranked),
        matched: job.skills.filter((s) => ranked.has(s.slug)).length,
      })),
    );
  }, [jobs, by]);

  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage, isPlaceholderData } = query;
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    // After a failure only the button retries, so a broken server is not hammered.
    if (!node || !hasNextPage || isFetchingNextPage || isError || isPlaceholderData) return;
    const observer = new IntersectionObserver(
      (entries) => entries[0]?.isIntersecting && void fetchNextPage(),
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isError, isPlaceholderData, fetchNextPage]);

  const canLoad = hasNextPage && !isFetchingNextPage && !isError && !isPlaceholderData;
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  useRestorePlace(jobs, canLoad ? loadMore : undefined);

  const retry = (
    <Button onClick={() => (query.data ? fetchNextPage() : query.refetch())}>Try again</Button>
  );

  if (!query.data) {
    return isError ? (
      <ErrorState title="The list did not load" action={retry}>
        The server did not answer. Your filters are kept.
      </ErrorState>
    ) : (
      <LoadingState label="Loading jobs" rows={6} />
    );
  }
  if (jobs.length === 0 && !isPlaceholderData) {
    return (
      // Nothing to hold against the line, so the page draws none (see OwnStackGuard).
      <div data-empty>
        <EmptyState title="No live ad matches these filters">
          Try fewer filters, or a shorter search.
        </EmptyState>
      </div>
    );
  }
  return (
    <section aria-label="Job ads" aria-busy={isPlaceholderData} className="relative">
      {/* The old rows stay readable while the new ones load: they are marked, never dimmed. */}
      {isPlaceholderData && (
        <p className="absolute top-0 right-0 z-10 -translate-y-1/2 bg-surface pl-2 text-xs font-semibold text-ink-2">
          Updating the list
        </p>
      )}
      <ol
        className={`border-t border-ink ${isPlaceholderData ? "border-dashed" : ""}`}
        data-testid="job-list"
      >
        {jobs.map((job, i) => (
          <JobRowItem
            key={job.id}
            job={job}
            mine={mineSet}
            saved={saved}
            copy={copies.has(job.id)}
            headings={headings[i]}
          />
        ))}
      </ol>
      <div ref={sentinel} />
      <div className="split max-sm:bg-surface">
        <div className="short-side flex flex-col items-start gap-2 py-6 max-sm:pr-0">
          {isError && (
            <p role="alert" className="text-sm font-medium">
              More ads did not load.
            </p>
          )}
          {hasNextPage ? (
            <Button onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage ? "Loading more" : "Show more"}
            </Button>
          ) : (
            <p className="text-sm text-ink-3">That is every ad for these filters.</p>
          )}
          <SaveNote />
        </div>
      </div>
    </section>
  );
}
