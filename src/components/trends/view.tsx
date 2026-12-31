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
import type { TrendsData } from "@/app/trends/data";
import { gqlFetch } from "@/graphql/client";
import { TrendsQuery } from "@/graphql/operations";
import type { SkillWithAds } from "@/server/skills";
import { selectHydrated, selectIsExample, selectSkills, useAppSelector } from "@/simulator";
import { TrendChart, type Line } from "./chart";
import {
  defaultCursor,
  MAX_SKILLS,
  monthName,
  parseSelection,
  percent,
  periodRange,
  shortPeriodName,
  spans,
  toSearch,
  toSeries,
  type Selection,
  type Series,
} from "./model";
import { ChartNotice } from "./chart-notice";
import { SkillChips } from "./chips";
import { CHOICE } from "./choice";
import { Compare } from "./compare";
import { PeriodChart } from "./period-chart";
import { Readout } from "./readout";
import { SourceSwitch } from "./switch";
import { TrendTable } from "./table";
import { useCompared } from "./use-compared";
import styles from "./trends.module.css";

async function fetchSeries(slug: string, signal: AbortSignal): Promise<Series> {
  const { trends } = await gqlFetch(TrendsQuery, { skills: [slug] }, { signal });
  const [series] = trends;
  if (!series) throw new Error("No series returned.");
  return toSeries({
    ...series,
    points: series.points.map((p) => ({
      ...p,
      status: p.status.toLowerCase() as "ok" | "partial" | "gap",
      ads: p.ads ?? null,
      totalAds: p.totalAds ?? null,
      share: p.share ?? null,
      reason: p.reason ?? null,
    })),
  });
}

/** "Aug–Dec 2022" gives up its year on a phone; "2016 to 2019" is all years. */
function splitYear(name: string): { label: string; rest?: string } {
  const year = / (\d{4})$/.exec(name);
  return year && !name.includes(" to ")
    ? { label: name.slice(0, year.index), rest: year[1] }
    : { label: name };
}

export function TrendsView({
  data,
  skills,
}: {
  data: TrendsData;
  skills: readonly SkillWithAds[];
}) {
  const { months, counts, comparison } = data;
  const names = useMemo(() => new Map(skills.map((s) => [s.slug, s.name])), [skills]);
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
  const selection = parseSelection(Object.fromEntries(searchParams), names, start);
  const yours = mine.size > 0 && selection.skills.join() === start.join();
  const [picked, setPicked] = useState<number | null>(null);
  const queries = useQueries({
    queries: selection.skills.map((slug) => ({
      queryKey: ["trend", slug],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchSeries(slug, signal),
      initialData: data.series.find((s) => s.slug === slug),
    })),
  });

  const change = (next: Selection) => {
    if (!compared.live) return;
    const search = toSearch(next, start).slice(1);
    const address = `/trends?data=sweden${search && `&${search}`}`;
    window.history.replaceState(null, "", keepRegion(address));
  };
  const compared = useCompared(
    selection.skills,
    (slug) => names.get(slug) ?? slug,
    (chosen) => change({ ...selection, skills: chosen }),
  );
  const { slots, still } = compared;

  const sources = <SourceSwitch current="sweden" skills={searchParams.get("skills")} />;
  if (months.length === 0) {
    return (
      <main data-own-line>
        {sources}
        <h1 className="sr-only">Trends</h1>
        <EmptyState title="No history loaded">
          The monthly counts are not in the database.
        </EmptyState>
      </main>
    );
  }

  const [from, to] = periodRange(months, selection.from, selection.to);
  const broken = spans(months).filter((s) => s.status === "partial");
  // Without two complete periods there is nothing to compare: only the months.
  const byMonth = selection.byMonth || !comparison;
  const shown = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const cursor =
    picked !== null && shown.includes(picked)
      ? picked
      : defaultCursor(months, from, shown[shown.length - 1]!);
  const lines: Line[] = selection.skills.flatMap((slug, i) => {
    const series = queries[i]?.data;
    return series ? [{ series, slot: slots.get(slug) ?? i, live: data.live[slug] ?? 0 }] : [];
  });
  const loading = selection.skills.filter((_, i) => queries[i]?.isPending);
  const failed = queries.filter((q) => q.isError);

  const first = months[0]!.month;
  const last = months[months.length - 1]!.month;
  const setPeriod = (a: string, b: string) =>
    change({
      ...selection,
      from: a === first ? null : a,
      to: b === last ? null : b,
      byMonth: true,
    });
  const whole = !selection.from && !selection.to;
  const presets = [
    {
      label: "All",
      rest: "months",
      pressed: whole,
      choose: () => setPeriod(first, last),
    },
    ...(comparison
      ? [comparison.before, comparison.after].map((p) => ({
          ...splitYear(shortPeriodName(p)),
          pressed: months[from]!.month === p.from && months[to]!.month === p.to,
          choose: () => setPeriod(p.from, p.to),
        }))
      : []),
  ];
  // Only months with something to plot can be chosen: the incomplete ones when drawn.
  const offered = months
    .filter((m) => m.status === "ok" || (selection.minimums && m.status === "partial"))
    .map((m) => m.month);
  const plotted = shown.map((i) => months[i]!.month).filter((m) => offered.includes(m));
  const firstPlotted = plotted[0] ?? months[shown[0]!]!.month;
  const lastPlotted = plotted[plotted.length - 1] ?? months[shown[shown.length - 1]!]!.month;
  // "All months", or a range that is none of the named ones.
  const dated = whole || presets.every((p) => !p.pressed);
  const gaps = spans(months).filter((s) => s.status === "gap");
  const damaged = spans(months, from, to).some((s) => s.status === "partial");
  const csv = selection.skills.length
    ? `/trends.csv?data=sweden&skills=${selection.skills.join(",")}`
    : null;

  return (
    <main data-own-line className={styles.palette}>
      {sources}
      <Compare
        comparison={comparison}
        movers={data.movers}
        lead={data.lead}
        readOn={data.readOn}
        names={names}
        dotted={dotted}
        dotWords={dotWords}
        slots={new Map(selection.skills.map((s) => [s, slots.get(s) ?? 0]))}
        full={selection.skills.length >= MAX_SKILLS}
        onAdd={compared.addFrom}
        onRemove={compared.removeFrom}
      >
        <div className="mt-6 pb-3 md:mt-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="timeline" className="wide scroll-mt-4 text-xl font-bold">
              Over time
            </h2>
            {comparison && (
              <div role="group" aria-label="View" className="flex gap-1">
                {(
                  [
                    ["By period", false],
                    ["By month", true],
                  ] as const
                ).map(([label, month]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={byMonth === month}
                    onClick={() => {
                      setPicked(null);
                      change({
                        ...selection,
                        byMonth: month,
                        from: null,
                        to: null,
                        minimums: false,
                      });
                    }}
                    className={CHOICE}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* One short line whoever is reading, so that nothing below it moves. */}
          <p data-testid="whose" className="mt-1 text-sm text-ink-2">
            {yours ? "Your skills." : `Share of each ${byMonth ? "month" : "period"}’s ads.`}
            {mine.size > 0 && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() =>
                    change({ ...selection, skills: [...(yours ? data.defaults : start)] })
                  }
                  className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
                >
                  {yours ? "Show the default" : "Show yours"}
                </button>
              </>
            )}
          </p>
        </div>

        <SkillChips
          selected={selection.skills}
          slots={slots}
          skills={skills}
          also={data.historical}
          figure={(slug) => (
            <>
              <Metric
                id="trend.live.share"
                params={{ skill: slug }}
                value={data.live[slug] ?? 0}
                format={percent}
              />
              <span className="sr-only"> today</span>
            </>
          )}
          loading={loading}
          failed={failed.length ? () => failed.forEach((q) => void q.refetch()) : null}
          onAdd={compared.add}
          onRemove={compared.remove}
        />

        {selection.skills.length === 0 ? (
          <EmptyState
            title="Nothing to draw"
            action={
              <Button onClick={() => change({ ...selection, skills: [...start] })}>
                Show the starting skills
              </Button>
            }
          >
            Add a skill to see its share of ads over time.
          </EmptyState>
        ) : (
          <>
            <section id="chart" tabIndex={-1} aria-label="Chart" className="min-w-0 scroll-mt-4">
              {byMonth ? (
                <>
                  <TrendChart
                    months={months}
                    range={[from, to]}
                    lines={lines}
                    cursor={cursor}
                    onCursor={setPicked}
                    still={still}
                    picked={cursor === picked}
                    minimums={selection.minimums}
                    readOn={data.readOn}
                    shown={shown}
                  />
                  {/* Under the chart they set, so that the chart stands still between the views. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
                    <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
                      {presets.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          aria-pressed={p.pressed}
                          onClick={p.choose}
                          className={CHOICE}
                        >
                          {p.label}
                          {/* A phone has one row: the rest of the name is still read out. */}
                          {p.rest && <span className="max-sm:sr-only"> {p.rest}</span>}
                        </button>
                      ))}
                    </div>
                    {damaged && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={selection.minimums}
                        onClick={() =>
                          change({ ...selection, byMonth: true, minimums: !selection.minimums })
                        }
                        className="group flex min-h-11 items-center gap-2 text-sm font-semibold"
                      >
                        <span aria-hidden="true" className={styles.switch} />
                        Show minimums
                      </button>
                    )}
                    {dated && (
                      <div className="flex flex-wrap gap-2">
                        {(["From", "To"] as const).map((end) => (
                          <label
                            key={end}
                            className="flex items-center gap-1.5 text-sm font-semibold"
                          >
                            {end}
                            <select
                              className={styles.select}
                              value={end === "From" ? firstPlotted : lastPlotted}
                              onChange={(e) => {
                                const value = e.target.value;
                                // The first and last that can be chosen stand for the history's ends,
                                // so that choosing them again brings the breaks back.
                                const start = value === offered[0] ? first : value;
                                const finish = value === offered[offered.length - 1] ? last : value;
                                const a = months[shown[0]!]!.month;
                                const b = months[shown[shown.length - 1]!]!.month;
                                if (end === "From") setPeriod(start, value > b ? finish : b);
                                else setPeriod(value < a ? start : a, finish);
                              }}
                            >
                              {months
                                .filter(
                                  (m) =>
                                    offered.includes(m.month) ||
                                    m.month === (end === "From" ? firstPlotted : lastPlotted),
                                )
                                .map((m) => (
                                  <option key={m.month} value={m.month}>
                                    {monthName(m.month)}
                                  </option>
                                ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  {damaged && selection.minimums && (
                    <p data-testid="chart-key" className="pt-2 text-sm text-ink-2">
                      <span aria-hidden="true" className={styles.keyComplete} /> Complete months{" "}
                      <span aria-hidden="true" className={`${styles.keyPartial} ml-3`} /> At least,
                      per year
                    </p>
                  )}
                </>
              ) : (
                <PeriodChart comparison={comparison!} months={months} lines={lines} still={still} />
              )}
            </section>
            {byMonth && (
              <div className="mt-4 max-w-xl">
                {/* No month is shown until one is picked: an old month must not pass for today. */}
                {cursor === picked ? (
                  <Readout
                    months={months}
                    shown={shown}
                    lines={lines}
                    cursor={cursor}
                    onCursor={setPicked}
                    liveAds={data.liveAds}
                  />
                ) : (
                  <div data-testid="month-hint" className="text-sm text-ink-2">
                    <p className="mb-2">Tap or point at the chart to read a month.</p>
                    <Button onClick={() => setPicked(cursor)}>Read a month</Button>
                  </div>
                )}
              </div>
            )}
            <div className="mt-4 min-w-0 pb-2">
              {broken.length > 0 && (
                <div data-testid="source-note" className="max-w-prose">
                  <p className="text-sm text-ink-2">
                    The public archive lost sentences in some months.
                  </p>
                  <p data-testid="month-counts" className="text-sm text-ink-2">
                    <Metric id="trend.months.status" params={{ status: "ok" }} value={counts.ok} />{" "}
                    complete months,{" "}
                    <Metric
                      id="trend.months.status"
                      params={{ status: "partial" }}
                      value={counts.partial}
                    />{" "}
                    incomplete
                    {counts.gap > 0 && (
                      <>
                        ,{" "}
                        <Metric
                          id="trend.months.status"
                          params={{ status: "gap" }}
                          value={counts.gap}
                        />{" "}
                        without data
                      </>
                    )}
                    .{" "}
                    <Link
                      href="/methods"
                      className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
                    >
                      How we checked
                    </Link>
                  </p>
                </div>
              )}
              {gaps.length > 0 && (
                <ul data-testid="gap-list" className="mt-3 text-sm text-ink-2">
                  {gaps.map((s) => (
                    <li key={s.from} data-number-source="trend_totals.reason">
                      No line for {monthName(months[s.from]!.month)}
                      {s.to > s.from && ` to ${monthName(months[s.to]!.month)}`}:{" "}
                      {months[s.from]!.reason ?? "no data"}.
                    </li>
                  ))}
                </ul>
              )}
              <TrendTable months={months} range={[from, to]} lines={lines} />
              <div className="flex flex-wrap gap-2 pt-2">
                {csv && (
                  <a href={csv} className={buttonClass("outline")}>
                    CSV of these skills
                  </a>
                )}
                <a href="/trends.csv?data=sweden" className={buttonClass("quiet")}>
                  CSV of everything
                </a>
              </div>
            </div>
          </>
        )}
      </Compare>
      <ChartNotice notice={compared.notice} onSeen={compared.seen} />
    </main>
  );
}
