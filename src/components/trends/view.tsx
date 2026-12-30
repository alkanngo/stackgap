"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Button, buttonClass } from "@/components/button";
import { isExampleStack } from "@/components/jobs/basis";
import { Metric } from "@/components/metric";
import { SkillCombobox } from "@/components/skill-combobox";
import { EmptyState } from "@/components/states";
import type { TrendsData } from "@/app/trends/data";
import { gqlFetch } from "@/graphql/client";
import { TrendsQuery } from "@/graphql/operations";
import type { SkillWithAds } from "@/server/skills";
import { selectHydrated, selectIsExample, selectSkills, useAppSelector } from "@/simulator";
import { TrendChart, type Line } from "./chart";
import { Mark } from "./mark";
import { MineDot, MineKey } from "./mine";
import {
  assignSlots,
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
import { Compare } from "./compare";
import { Periods } from "./periods";
import { Readout } from "./readout";
import { TrendTable } from "./table";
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
  // Lines that were there from the start; any other draws itself in when it arrives.
  const [still, setStill] = useState(() => new Set(selection.skills));
  // The list of the combobox is only filled once someone goes to it.
  const [searching, setSearching] = useState(false);
  const chosen = selection.skills.join();
  const [marks, setMarks] = useState(() => ({
    chosen,
    slots: assignSlots(new Map(), selection.skills),
  }));
  // Adjusted while rendering, as React advises for state that follows a changed input.
  if (marks.chosen !== chosen) {
    setMarks({ chosen, slots: assignSlots(marks.slots, selection.skills) });
  }
  const { slots } = marks;

  const queries = useQueries({
    queries: selection.skills.map((slug) => ({
      queryKey: ["trend", slug],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchSeries(slug, signal),
      initialData: data.series.find((s) => s.slug === slug),
    })),
  });

  const change = (next: Selection) => {
    window.history.replaceState(null, "", `/trends${toSearch(next, start)}`);
  };
  const add = (slug: string) => {
    if (selection.skills.length >= MAX_SKILLS || selection.skills.includes(slug)) return;
    change({ ...selection, skills: [...selection.skills, slug] });
  };
  const remove = (slug: string) => {
    setStill((previous) => new Set([...previous].filter((s) => s !== slug)));
    change({ ...selection, skills: selection.skills.filter((s) => s !== slug) });
  };

  if (months.length === 0) {
    return (
      <main data-own-line>
        <h1 className="sr-only">Trends</h1>
        <EmptyState title="No history loaded">
          The monthly counts are not in the database.
        </EmptyState>
      </main>
    );
  }

  const [from, to] = periodRange(months, selection.from, selection.to);
  const broken = spans(months).filter((s) => s.status === "partial");
  // With no period chosen and not all months asked for, only the complete ones are drawn.
  const canComplete = broken.length > 0 && months.some((m) => m.status === "ok");
  const complete = canComplete && !selection.all && !selection.from && !selection.to;
  const shown = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(
    (i) => !complete || months[i]!.status !== "partial",
  );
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
      all: true,
    });
  const whole = !selection.from && !selection.to;
  const presets = [
    ...(canComplete
      ? [
          {
            label: "Complete",
            rest: "months",
            pressed: complete,
            choose: () =>
              change({ ...selection, from: null, to: null, all: false, minimums: false }),
          },
        ]
      : []),
    {
      label: "All",
      rest: "months",
      pressed: !complete && whole,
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
  // "All months", or a range that is none of the named ones.
  const dated = !complete && (whole || presets.every((p) => !p.pressed));
  const gaps = spans(months).filter((s) => s.status === "gap");
  const damaged = spans(months, from, to).some((s) => s.status === "partial");
  const csv = selection.skills.length ? `/trends.csv?skills=${selection.skills.join(",")}` : null;

  return (
    <main data-own-line className={styles.palette}>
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
        onAdd={add}
        onRemove={remove}
      />

      <div className="mt-12 pb-3">
        <h2 id="timeline" className="wide scroll-mt-4 text-xl font-bold">
          Month by month
        </h2>
        {/* One short line whoever is reading, so that nothing below it moves. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-ink-2">
          <p data-testid="whose">
            {yours ? "Your skills." : "Share of each month’s ads."}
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
          {dotted.size > 0 && <MineKey words={dotWords} />}
        </div>
      </div>

      <section aria-label="Choose what to compare" className="pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ul aria-label="Skills on the chart" className="contents">
              {selection.skills.map((slug) => (
                <li
                  key={slug}
                  className="flex min-h-11 items-center gap-1.5 rounded-control border border-edge bg-raised pl-2.5 text-sm font-semibold md:gap-2 md:pl-3"
                >
                  <Mark slot={slots.get(slug) ?? 0} />
                  <span>
                    {dotted.has(slug) && <MineDot words={dotWords} />}
                    {names.get(slug)}
                  </span>
                  {/* A narrow chart has no room for names at today's marks: the chip has both. */}
                  <span className="font-normal whitespace-nowrap text-ink-2 md:hidden">
                    <Metric
                      id="trend.live.share"
                      params={{ skill: slug }}
                      value={data.live[slug] ?? 0}
                      format={percent}
                    />
                    <span className="sr-only"> today</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(slug)}
                    aria-label={`Remove ${names.get(slug)}`}
                    className="-ml-2 flex h-11 w-9 items-center justify-center md:-ml-2 md:w-11 rounded-control text-base font-normal text-ink-2 hover:text-ink"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
            <div
              className="min-w-36 flex-1 sm:w-56 sm:flex-none"
              onFocus={() => setSearching(true)}
              onPointerEnter={() => setSearching(true)}
            >
              {selection.skills.length < MAX_SKILLS ? (
                <SkillCombobox
                  label="Add a skill"
                  options={searching ? skills : []}
                  // A skill no open ad names still has its history.
                  also={data.historical}
                  owned={new Set(selection.skills)}
                  onAdd={add}
                />
              ) : (
                <p className="text-sm text-ink-2">
                  Six skills is the most. Remove one to add another.
                </p>
              )}
            </div>
          </div>
          <p role="status" className="min-h-5 text-sm text-ink-2">
            {loading.length > 0 && `Loading ${loading.map((s) => names.get(s) ?? s).join(", ")}`}
          </p>
          {failed.length > 0 && (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm">
              <p className="font-semibold">A line did not load.</p>
              <Button onClick={() => failed.forEach((q) => void q.refetch())}>Try again</Button>
            </div>
          )}
        </div>
        {/* The range stands over the chart it sets, with the skills. */}
        {selection.skills.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={p.pressed}
                  onClick={p.choose}
                  className="min-h-11 rounded-control border border-edge px-3 text-sm text-ink-2 hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface"
                >
                  {p.label}
                  {/* A phone has one row: the rest of the name is still read out. */}
                  {p.rest && <span className="max-sm:sr-only"> {p.rest}</span>}
                </button>
              ))}
            </div>
            {damaged && !complete && (
              <button
                type="button"
                role="switch"
                aria-checked={selection.minimums}
                onClick={() => change({ ...selection, all: true, minimums: !selection.minimums })}
                className="group flex min-h-11 items-center gap-2 text-sm font-semibold"
              >
                <span aria-hidden="true" className={styles.switch} />
                Show minimums
              </button>
            )}
            {dated && (
              <div className="flex gap-2">
                {(["From", "To"] as const).map((end) => (
                  <label key={end} className="flex items-center gap-1.5 text-sm font-semibold">
                    {end}
                    <select
                      className={styles.select}
                      value={months[shown[end === "From" ? 0 : shown.length - 1]!]!.month}
                      onChange={(e) => {
                        const value = e.target.value;
                        const a = months[shown[0]!]!.month;
                        const b = months[shown[shown.length - 1]!]!.month;
                        if (end === "From") setPeriod(value, value > b ? value : b);
                        else setPeriod(value < a ? value : a, value);
                      }}
                    >
                      {months.map((m) => (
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
        )}
      </section>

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
        <div className={styles.board}>
          <section aria-label="Chart" className={`${styles.plotted} min-w-0 md:pr-4`}>
            {damaged && selection.minimums && (
              <p data-testid="chart-key" className="pb-2 text-sm text-ink-2">
                <span aria-hidden="true" className={styles.keyComplete} /> Complete months{" "}
                <span aria-hidden="true" className={`${styles.keyPartial} ml-3`} /> At least, per
                year
              </p>
            )}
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
              complete={complete}
              shown={shown}
            />
            {complete && (
              <p data-testid="not-shown" className="pt-1 text-sm text-ink-2">
                Ad text was lost in{" "}
                {broken
                  .map((s) =>
                    s.to > s.from
                      ? `${monthName(months[s.from]!.month)} to ${monthName(months[s.to]!.month)}`
                      : monthName(months[s.from]!.month),
                  )
                  .join(" and ")}
                , so those months are left out.{" "}
                <button
                  type="button"
                  onClick={() => setPeriod(first, last)}
                  className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
                >
                  Show all months
                </button>
              </p>
            )}
          </section>
          <div className={`${styles.side} md:pl-5`}>
            <div className={`${styles.reading} mt-4 md:mt-0`}>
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
                <div data-testid="month-hint" className="max-w-prose text-sm text-ink-2">
                  <p className="mb-2">Tap or point at the chart to read a month.</p>
                  <Button onClick={() => setPicked(cursor)}>Read a month</Button>
                </div>
              )}
            </div>
            {comparison && lines.length > 0 && (
              <div className={`${styles.figures} mt-4`}>
                <Periods comparison={comparison} months={months} lines={lines} />
              </div>
            )}
          </div>
          <div className={`${styles.details} mt-4 min-w-0 pb-2 md:pr-6`}>
            {!complete && broken.length > 0 && (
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
              <a href="/trends.csv" className={buttonClass("quiet")}>
                CSV of everything
              </a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
