"use client";

import { keepRegion } from "@/components/use-region";
import { RegionLink as Link } from "@/components/region-link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Button, buttonClass } from "@/components/button";
import { isExampleStack } from "@/components/jobs/basis";
import { Metric } from "@/components/metric";
import { EmptyState } from "@/components/states";
import type { HnData } from "@/app/trends/hn-data";
import { gqlFetch } from "@/graphql/client";
import { HiringTrendsQuery } from "@/graphql/operations";
import type { SkillWithAds } from "@/server/skills";
import { selectHydrated, selectIsExample, selectSkills, useAppSelector } from "@/simulator";
import { ChartNotice } from "./chart-notice";
import { SkillChips } from "./chips";
import { HnChart, type HnLine } from "./hn-chart";
import { HnLead, HnMovers } from "./hn-compare";
import { shareOf, type HnSeries } from "./hn-model";
import { HnReadout } from "./hn-readout";
import { HnTable } from "./hn-table";
import { MAX_SKILLS, parseSelection, percent } from "./model";
import { SourceSwitch } from "./switch";
import styles from "./trends.module.css";
import { useCompared } from "./use-compared";

async function fetchSeries(slug: string, signal: AbortSignal): Promise<HnSeries> {
  const { hiringTrends } = await gqlFetch(HiringTrendsQuery, { skills: [slug] }, { signal });
  const [series] = hiringTrends;
  if (!series) throw new Error("No series returned.");
  return { slug: series.slug, name: series.name, ads: series.points.map((p) => p.ads) };
}

export function HnView({ data, skills }: { data: HnData; skills: readonly SkillWithAds[] }) {
  const { quarters } = data;
  const names = useMemo(() => new Map(skills.map((s) => [s.slug, s.name])), [skills]);
  const nameOf = (slug: string) => names.get(slug) ?? slug;
  // The URL is the state: the server read it for the first paint, and Back restores it.
  const searchParams = useSearchParams();
  // A visitor with skills of their own starts from up to three of them. The server, and the
  // first render, only know the default; an address that names skills wins over both.
  const hydrated = useAppSelector(selectHydrated);
  const isExample = useAppSelector(selectIsExample);
  const stack = useAppSelector(selectSkills);
  const mine = new Set(hydrated && !isExample ? stack.filter((s) => names.has(s)) : []);
  const start = mine.size ? [...mine].slice(0, 3) : data.defaults;
  // What gets a dot: the server paints the example's, which is what a new visitor has.
  const dotted = new Set(stack);
  const dotWords = isExampleStack(stack) ? "in the example" : "in my skills";
  const selected = parseSelection(Object.fromEntries(searchParams), names, start).skills;
  const yours = mine.size > 0 && selected.join() === start.join();
  const [picked, setPicked] = useState<number | null>(null);

  const choose = (chosen: readonly string[]) => {
    const search = chosen.join() === start.join() ? "" : `?skills=${chosen.join(",")}`;
    window.history.replaceState(null, "", keepRegion(`/trends${search}`));
  };
  const compared = useCompared(selected, nameOf, choose);
  const queries = useQueries({
    queries: selected.map((slug) => ({
      queryKey: ["hiring", slug],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchSeries(slug, signal),
      initialData: data.series.find((s) => s.slug === slug),
    })),
  });

  const sources = <SourceSwitch current="hn" skills={searchParams.get("skills")} />;
  const lean = (
    <p data-testid="lean" className="max-w-prose pt-3 text-sm text-ink-2">
      Hacker News leans towards US and startup jobs, and is not a sample of the job market.
    </p>
  );
  if (quarters.length === 0) {
    return (
      <main data-own-line>
        {sources}
        <h1 className="sr-only">Trends</h1>
        <EmptyState title="No history loaded">
          The quarterly counts are not in the database.
        </EmptyState>
      </main>
    );
  }

  const last = quarters.length - 1;
  const cursor = picked ?? last;
  const lines: HnLine[] = selected.flatMap((slug, i) => {
    const series = queries[i]?.data;
    return series ? [{ series, slot: compared.slots.get(slug) ?? i }] : [];
  });
  const loading = selected.filter((_, i) => queries[i]?.isPending);
  const failed = queries.filter((q) => q.isError);

  return (
    <main data-own-line className={styles.palette}>
      {sources}
      {lean}
      <HnLead data={data} nameOf={nameOf} />

      <div className="mt-6 pb-3 md:mt-8">
        <h2 id="timeline" className="wide scroll-mt-4 text-xl font-bold">
          Over time
        </h2>
        {/* One short line whoever is reading, so that nothing below it moves. */}
        <p data-testid="whose" className="mt-1 text-sm text-ink-2">
          {yours ? "Your skills." : "Share of each quarter’s posts."}
          {mine.size > 0 && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => compared.live && choose(yours ? data.defaults : start)}
                className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
              >
                {yours ? "Show the default" : "Show yours"}
              </button>
            </>
          )}
        </p>
      </div>

      <SkillChips
        selected={selected}
        slots={compared.slots}
        skills={skills}
        also={data.historical}
        figure={(slug) => {
          const series = queries[selected.indexOf(slug)]?.data;
          return series ? (
            <Metric
              id="trend.hn.quarter.share"
              params={{ skill: slug, quarter: quarters[last]!.quarter }}
              value={shareOf(series, quarters, last) ?? 0}
              format={percent}
            />
          ) : null;
        }}
        loading={loading}
        failed={failed.length ? () => failed.forEach((q) => void q.refetch()) : null}
        onAdd={compared.add}
        onRemove={compared.remove}
      />

      {selected.length === 0 ? (
        <EmptyState
          title="Nothing to draw"
          action={
            <Button onClick={() => compared.live && choose(start)}>Show the starting skills</Button>
          }
        >
          Add a skill to see its share of posts over time.
        </EmptyState>
      ) : (
        <>
          <section id="chart" tabIndex={-1} aria-label="Chart" className="min-w-0 scroll-mt-4">
            <HnChart
              quarters={quarters}
              lines={lines}
              readOn={data.readOn}
              cursor={cursor}
              onCursor={setPicked}
              still={compared.still}
            />
          </section>
          <div className="mt-4 max-w-xl">
            <HnReadout
              quarters={quarters}
              lines={lines}
              readOn={data.readOn}
              cursor={cursor}
              onCursor={setPicked}
            />
          </div>
          <div className="mt-4 min-w-0 pb-2">
            <HnTable quarters={quarters} lines={lines} readOn={data.readOn} />
          </div>
        </>
      )}

      <div data-testid="source-note" className="max-w-prose text-sm text-ink-2">
        <p>
          <Metric id="trend.hn.posts" value={data.posts} /> posts from{" "}
          <Metric id="trend.hn.threads" value={data.threads} /> monthly “Who is hiring?” threads.
          One post counts as one ad.
        </p>
        {data.accuracy && (
          <p data-testid="hn-accuracy">
            Skills are read by rules. On{" "}
            <Metric id="quality.hn.sample" value={data.accuracy.sample} /> posts with AI-made
            labels, precision was{" "}
            <Metric id="quality.hn.precision" value={data.accuracy.precision} format={percent} />{" "}
            and recall{" "}
            <Metric id="quality.hn.recall" value={data.accuracy.recall} format={percent} />;{" "}
            <Metric id="quality.hn.other" value={data.accuracy.other} /> of the posts were not job
            ads.{" "}
            <Link
              href="/methods"
              className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
            >
              How we checked
            </Link>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 pt-2">
        {selected.length > 0 && (
          <a href={`/trends.csv?skills=${selected.join(",")}`} className={buttonClass("outline")}>
            CSV of these skills
          </a>
        )}
        <a href="/trends.csv" className={buttonClass("quiet")}>
          CSV of everything
        </a>
      </div>

      <HnMovers
        data={data}
        nameOf={nameOf}
        dotted={dotted}
        dotWords={dotWords}
        slots={new Map(selected.map((s) => [s, compared.slots.get(s) ?? 0]))}
        full={selected.length >= MAX_SKILLS}
        onAdd={compared.addFrom}
        onRemove={compared.removeFrom}
      />
      <ChartNotice notice={compared.notice} onSeen={compared.seen} />
    </main>
  );
}
