"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { RegionLink } from "@/components/region-link";
import { formatPercent } from "@/lib/format";
import { plural } from "@/lib/plural";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Button, buttonClass } from "@/components/button";
import { PAGE_TITLE } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { RegionSelect, type RegionInfo } from "@/components/region-select";
import { sourceNote, SOURCE_NOTE_SHORT } from "@/components/source-note";
import type { SkillOption } from "@/components/skill-combobox";
import type { Region } from "@/contract";
import { gqlFetch } from "@/graphql/client";
import type { JobFilter, JobSort, Region as GraphQLRegion } from "@/graphql/generated/graphql";
import { JobsQuery } from "@/graphql/operations";
import { selectHydrated, selectSkills, useAppSelector, useUndoRedoShortcuts } from "@/simulator";
import { AddPrompt } from "./add-prompt";
import { Basis, isExampleStack } from "./basis";
import { FilterForm } from "./filter-form";
import { JobRowItem } from "./job-row";
import { LineName, MatchRule } from "./line-words";
import { NoneYet } from "./none-yet";
import { FULL_SKILLS } from "@/lib/match/rank";
import { Metric } from "@/components/metric";
import {
  copiesIn,
  countryLiesIn,
  fromGraphQL,
  matchOf,
  openingsOf,
  type Counts,
  type JobRow,
  type JobsPage,
} from "./model";
import { useRestorePlace } from "./place";
import { countThinMatches } from "./thin-count";
import { ThinHeading } from "./thin-heading";
import {
  NO_FILTERS,
  dependsOnSkills,
  jobsHref,
  parseParams,
  toFilter,
  toSearch,
  type JobsParams,
} from "./params";
import { JobCountsQuery } from "./queries";
import { SaveNote } from "./save-note";
import { SavedList } from "./saved-list";
import { useSavedJobs } from "./use-saved";

const PAGE_SIZE = 20;

export type JobsViewProps = {
  /** The first page as the server read it, for the filters in `search`. */
  initial: { search: string; page: JobsPage; counts: Counts } | null;
  saved: JobRow[];
  skills: SkillOption[];
  countries: string[];
  regions: RegionInfo;
};

/** The same filter as the server's, with GraphQL's upper-case enum names. */
function toGraphQLFilter(p: JobsParams): JobFilter {
  const filter = toFilter(p);
  return {
    ...filter,
    region: filter.region?.toUpperCase().replace("-", "_") as GraphQLRegion | undefined,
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

export function JobsView({ initial, saved, skills, countries, regions }: JobsViewProps) {
  useUndoRedoShortcuts();
  const search = useSearchParams();
  const address = useMemo(() => parseParams(new URLSearchParams(search)), [search]);
  const stack = useAppSelector(selectSkills);
  const hydrated = useAppSelector(selectHydrated);
  // Without skills nothing is matched: newest first, and nothing that asks for a match.
  const none = hydrated && stack.length === 0;
  const params = useMemo<JobsParams>(
    () => (none ? { ...address, sort: "newest", min: null, over: false } : address),
    [address, none],
  );
  const mine = useMemo(() => sorted(stack), [stack]);
  const mineSet = useMemo(() => new Set(mine), [mine]);
  const savedRows = useSavedJobs(saved).data;
  const savedView = params.view === "saved";
  const router = useRouter();
  // A new page from the server, not only a new address: the countries and the skills' counts are
  // the region's.
  const chooseRegion = (region: Region) => {
    const country =
      address.country && countryLiesIn(address.country, region) ? address.country : null;
    router.push(jobsHref({ ...address, region, country }), { scroll: false });
  };

  return (
    // No rule down this page: the list is plain columns, and the line is a divider in it.
    <main data-own-line>
      <Header
        params={params}
        initial={initial}
        mine={mine}
        savedRows={savedRows}
        hydrated={hydrated}
        skills={skills}
      />
      {savedView ? (
        <SavedList initial={saved} mine={mineSet} />
      ) : (
        <>
          <RegionSelect
            {...regions}
            value={address.region}
            onChange={chooseRegion}
            after={
              <>
                <span className="sm:hidden">{SOURCE_NOTE_SHORT}</span>
                <span className="max-sm:hidden">
                  {sourceNote(regions.publicSite?.includes(address.region) ?? false)}
                </span>
              </>
            }
          />
          <FilterForm
            params={params}
            skills={skills}
            countries={countries}
            apply={apply}
            noSkills={none}
          />
          {none ? (
            <div className="pt-2" />
          ) : (
            <div className="split max-sm:block max-sm:bg-surface sm:py-1.5">
              <div className="short-side max-sm:pr-0">
                <Basis />
              </div>
            </div>
          )}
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
      // awaited together: one that fails alone, as at a page change, would go unhandled
      const [thin, data] = await Promise.all([
        countThinMatches(toSearch({ ...params, view: "all" }), mine),
        gqlFetch(
          JobCountsQuery,
          {
            filter,
            overFilter: { ...filter, over: true },
            shortFilter: { ...filter, over: false },
            mySkills: mine,
          },
          { signal },
        ),
      ]);
      return {
        all: data.all.totalCount,
        over: data.over.totalCount,
        short: data.short.totalCount,
        thin,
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
  skills,
}: {
  params: JobsParams;
  initial: JobsViewProps["initial"];
  mine: string[];
  savedRows: JobRow[];
  hydrated: boolean;
  skills: SkillOption[];
}) {
  const counts = useCounts(params, initial, mine);
  const none = hydrated && mine.length === 0;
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
  const small = "text-sm font-semibold";
  const figure = "flex flex-wrap items-baseline gap-x-2";
  const label = "text-sm font-semibold";
  const savedCount = savedRows.length;
  // "You match" is said of the visitor's own skills only.
  const example = isExampleStack(mine);
  const mineSet = new Set(mine);
  const savedMatches = savedRows.map((job) => matchOf(job.skills, mineSet));
  const savedOver = savedMatches.filter((m) => m.over).length;
  const savedUnscored = savedMatches.filter((m) => m.percent === null).length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 pt-2 pb-2 sm:pt-3 md:pt-5">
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
      {none && (
        <div data-match className="basis-full pt-3">
          <AddPrompt skills={skills} />
        </div>
      )}
      {/* counts of nothing say nothing: the list says why it is empty */}
      {!none && params.view === "all" && data?.all !== 0 && (
        <div data-match className="flex flex-wrap items-baseline gap-x-4">
          <p className={`${figure} text-over`}>
            {data ? (
              <Metric
                id="jobs.count"
                params={countParams(true)}
                value={data.over}
                className={big}
              />
            ) : (
              <span aria-hidden="true" className={big}>
                –
              </span>
            )}
            <span className={label}>
              {example
                ? data?.over === 1
                  ? "ad matches"
                  : "ads match"
                : `${plural(data?.over ?? 0, "ad", "ads")} you match`}
            </span>
          </p>
          <p className="flex flex-wrap items-baseline gap-x-1 text-ink-2">
            {data ? (
              <Metric
                id="jobs.count"
                params={countParams(false)}
                value={data.short}
                className={data.params.over ? `${small} text-ink-3` : small}
              />
            ) : (
              <span aria-hidden="true" className={`${small} text-hairline`}>
                –
              </span>
            )}
            <span className={label}>
              <span className="sr-only">{plural(data?.short ?? 0, "ad", "ads")} </span>
              <LineName />
              {data?.params.over && ", hidden"}
            </span>
          </p>
        </div>
      )}
      {!none && params.view === "saved" && savedCount > 0 && (
        <div data-match className="flex flex-wrap items-baseline gap-x-4">
          <p className={`${figure} text-over`}>
            {!example && <span className={label}>You match</span>}
            <span className={big} data-number-source="your saved ads">
              {savedOver}
            </span>
            <span className={label} data-number-source="your saved ads">
              of {savedCount} saved {plural(savedCount, "ad", "ads")}
              {example && (savedOver === 1 ? " matches" : " match")}
            </span>
          </p>
          <p className="flex flex-wrap items-baseline gap-x-1 text-ink-2">
            <span className={small} data-number-source="your saved ads">
              {savedCount - savedOver - savedUnscored}
            </span>
            <span className={label}>
              <LineName />
            </span>
            {savedUnscored > 0 && (
              <span className="text-sm text-ink-3" data-number-source="your saved ads">
                {savedUnscored} more without a score
              </span>
            )}
          </p>
        </div>
      )}
      <p role="status" className="sr-only">
        {hydrated && data && params.view === "all" && (
          <>
            <Metric id="jobs.count" params={countParams()} value={data.all} />{" "}
            {plural(data.all, "ad passes", "ads pass")} the filters.
            {!none && (
              <>
                {" "}
                {!example && "You match "}
                <Metric id="jobs.count" params={countParams(true)} value={data.over} />
                {example && " match"}.
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}

type CountsData = NonNullable<ReturnType<typeof useCounts>["data"]>;

const GROUP = "flex flex-wrap items-baseline gap-x-3 border-b border-ink pt-1.5 pb-1 sm:pt-3";

/** How many ads match, traced to its query. */
function OverCount({ counts }: { counts: CountsData }) {
  return (
    <Metric
      id="jobs.count"
      params={{ ...toFilter(counts.params), over: true, mySkills: counts.mine }}
      value={counts.over}
    />
  );
}

/**
 * The head of the ads that match. Where every one of them names too few skills to judge, this one
 * head says so: a second would leave it standing over nothing.
 */
function MatchHeading({ counts, allThin }: { counts: CountsData; allThin: boolean }) {
  return (
    <div data-group-heading data-thin-heading={allThin || undefined} className={GROUP}>
      <h2 className="text-base font-bold">
        <span data-number-source="match rule">{formatPercent(70)}</span> or more
      </h2>
      <p className="text-sm text-ink-2">
        <OverCount counts={counts} /> {plural(counts.over, "ad", "ads")}
      </p>
      {allThin && (
        <p className="text-sm text-ink-2">
          <strong className="font-bold text-ink">Too few skills to judge:</strong>{" "}
          {counts.over === 1 ? "it names" : "each names"} only two or three.
        </p>
      )}
      {/*
       * The rule where it explains something: why 2 of 3 skills need not be 67 %. On a phone,
       * where the list starts with this head, it stands on the line instead.
       */}
      <p className="text-sm text-ink-2 max-sm:hidden">
        <RuleWords />
      </p>
      <p className="text-sm">
        <RegionLink href="/methods" className="underline underline-offset-4">
          How it works
        </RegionLink>
      </p>
    </div>
  );
}

function RuleWords() {
  return (
    <>
      <MatchRule /> <span data-number-source="definition">Nice-to-haves count less.</span>
    </>
  );
}

/** The 70 % line, across the list between the last ad you match and the first below it. */
function LineDivider({ counts }: { counts: CountsData }) {
  const count = (over: boolean, value: number) => (
    <Metric
      id="jobs.count"
      params={{ ...toFilter(counts.params), over, mySkills: counts.mine }}
      value={value}
    />
  );
  return (
    <div data-line-divider className="border-t-4 border-ink pt-1 pb-1">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <strong className="text-base font-bold">
          <LineName lead="" />
        </strong>
        <span className="text-sm text-ink-2">
          {count(true, counts.over)}{" "}
          {isExampleStack(counts.mine)
            ? `${counts.over === 1 ? "ad matches" : "ads match"} above, `
            : `${plural(counts.over, "ad", "ads")} you match above, `}
          {count(false, counts.short)} below
        </span>
      </p>
      <p className="text-sm text-ink-2 sm:hidden">
        <RuleWords />
      </p>
    </div>
  );
}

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
  const counts = useCounts(params, initial, mine).data;
  // What the other filters leave, and how many of those the skills match.
  const narrowed = mine.length > 0 && (params.over || params.min !== null);
  const without = useCounts(
    narrowed ? { ...params, over: false, min: null } : params,
    initial,
    mine,
  ).data;
  const key = listKey(params);
  const uses = dependsOnSkills(params);
  const seeded = initial?.search === key && (!uses || isExampleStack(mine));
  const query = useInfiniteQuery({
    queryKey: ["jobs", key, uses ? mine : null],
    queryFn: async ({ pageParam, signal }): Promise<JobsPage> => {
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
          pages: [initial.page],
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
  const openings = useMemo(() => openingsOf(jobs), [jobs]);
  const copies = useMemo(() => copiesIn(openings.map((ads) => ads[0]!)), [openings]);

  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage, isPlaceholderData } = query;
  // In the best order the list reads in groups: the matches, those of them that name only two or
  // three skills, the line, the others. Each head stands once, however many pages are read.
  const grouped = params.sort === "match" && mine.length > 0 && !isPlaceholderData;
  const matches = grouped ? openings.map((ads) => matchOf(ads[0]!.skills, mineSet)) : [];
  const cut = matches.findIndex((m) => !m.over);
  const thin = matches.findIndex((m, i) => m.over && openings[i]![0]!.skills.length < FULL_SKILLS);
  const shown = counts?.mine.join() === mine.join() ? counts : undefined;
  const above = (i: number) => {
    if (!grouped || !shown) return undefined;
    if (i === 0 && matches[0]!.over) return <MatchHeading counts={shown} allThin={thin === 0} />;
    if (i === thin) {
      return (
        <ThinHeading
          count={shown.thin}
          source="matching ads naming two or three skills"
          of={{ total: shown.over, figure: <OverCount counts={shown} /> }}
        />
      );
    }
    if (i > 0 && i === cut) return <LineDivider counts={shown} />;
    return undefined;
  };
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
    const cleared: JobsParams = { ...NO_FILTERS, view: params.view, region: params.region };
    if (narrowed && without?.mine.join() === mine.join() && without.over === 0 && without.all > 0) {
      return <NoneYet params={params} mine={mine} apply={apply} />;
    }
    return (
      // Nothing to hold against the line, so the page draws none (see OwnStackGuard).
      <div data-empty className="py-10">
        <h2 className="wide text-xl font-bold wrap-anywhere" data-number-source="search words">
          {params.q ? `No ads for “${params.q}”` : "No ads for these filters"}
        </h2>
        <Link
          href={jobsHref(cleared)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            apply(cleared);
          }}
          className={`mt-5 ${buttonClass("outline")}`}
        >
          Clear search and filters
        </Link>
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
        {openings.map((ads, i) => (
          <JobRowItem
            key={ads[0]!.id}
            job={ads[0]!}
            openings={ads}
            mine={mineSet}
            saved={saved}
            copy={copies.has(ads[0]!.id)}
            region={params.region}
            above={above(i)}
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
