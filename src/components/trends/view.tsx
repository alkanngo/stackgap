"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Button, buttonClass } from "@/components/button";
import { Metric } from "@/components/metric";
import { SkillCombobox } from "@/components/skill-combobox";
import { EmptyState } from "@/components/states";
import type { TrendsData } from "@/app/trends/data";
import { gqlFetch } from "@/graphql/client";
import { TrendsQuery } from "@/graphql/operations";
import type { SkillWithAds } from "@/server/skills";
import { TrendChart, type Line } from "./chart";
import { Mark } from "./mark";
import {
  assignSlots,
  defaultCursor,
  MAX_AREAS,
  MAX_SKILLS,
  monthName,
  parseSelection,
  periodRange,
  spans,
  toSearch,
  toSeries,
  type Selection,
  type Series,
} from "./model";
import { Compare } from "./compare";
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
  const selection = parseSelection(Object.fromEntries(searchParams), names, data.defaults);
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
    window.history.replaceState(null, "", `/trends${toSearch(next, data.defaults)}`);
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
  const cursor =
    picked !== null && picked >= from && picked <= to ? picked : defaultCursor(months, from, to);
  const lines: Line[] = selection.skills.flatMap((slug, i) => {
    const series = queries[i]?.data;
    return series ? [{ series, slot: slots.get(slug) ?? i, live: data.live[slug] ?? 0 }] : [];
  });
  // With one skill there is room to write what each complete period came to.
  const only =
    lines.length === 1 ? data.movers.find((m) => m.slug === lines[0]!.series.slug) : null;
  const periods =
    only && comparison
      ? [
          { from: comparison.before.from, to: comparison.before.to, share: only.before },
          { from: comparison.after.from, to: comparison.after.to, share: only.middle },
        ]
      : [];
  const loading = selection.skills.filter((_, i) => queries[i]?.isPending);
  const failed = queries.filter((q) => q.isError);

  const first = months[0]!.month;
  const last = months[months.length - 1]!.month;
  const setPeriod = (a: string, b: string) =>
    change({ ...selection, from: a === first ? null : a, to: b === last ? null : b });
  const presets = [
    { label: "All months", a: first, b: last },
    ...(comparison ? [{ label: "2016 to 2019", a: first, b: comparison.before.to }] : []),
    ...(comparison ? [{ label: "Since 2022", a: "2022-01", b: last }] : []),
  ];
  const broken = spans(months).filter((s) => s.status === "partial");
  const gaps = spans(months).filter((s) => s.status === "gap");
  const csv = selection.skills.length ? `/trends.csv?skills=${selection.skills.join(",")}` : null;

  return (
    <main data-own-line className={styles.palette}>
      <Compare
        comparison={comparison}
        movers={data.movers}
        lead={data.lead}
        readOn={data.readOn}
        names={names}
        slots={new Map(selection.skills.map((s) => [s, slots.get(s) ?? 0]))}
        full={selection.skills.length >= MAX_SKILLS}
        onAdd={add}
        onRemove={remove}
      />

      <div className="mt-12 pb-3">
        <h2 id="timeline" className="wide scroll-mt-4 text-xl font-bold">
          Month by month
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Share of the ads published each month that name a skill. Add skills to compare them.
        </p>
      </div>

      <section aria-label="Choose what to compare" className="pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ul aria-label="Skills on the chart" className="contents">
              {selection.skills.map((slug) => (
                <li key={slug}>
                  <button
                    type="button"
                    onClick={() => remove(slug)}
                    aria-label={`Remove ${names.get(slug)}`}
                    className="flex min-h-11 items-center gap-2 rounded-control border border-edge bg-raised px-3 text-sm font-semibold hover:border-ink"
                  >
                    <Mark slot={slots.get(slug) ?? 0} />
                    {names.get(slug)}
                    <span aria-hidden="true" className="text-ink-3">
                      ×
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div
              className="w-full sm:w-56"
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
          <p role="status" className="text-sm text-ink-2">
            {loading.length > 0 && `Loading ${loading.map((s) => names.get(s) ?? s).join(", ")}`}
          </p>
          {failed.length > 0 && (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm">
              <p className="font-semibold">A line did not load.</p>
              <Button onClick={() => failed.forEach((q) => void q.refetch())}>Try again</Button>
            </div>
          )}
        </div>
      </section>

      {selection.skills.length === 0 ? (
        <EmptyState
          title="Nothing to draw"
          action={
            <Button onClick={() => change({ ...selection, skills: [...data.defaults] })}>
              Show the starting line
            </Button>
          }
        >
          Add a skill to see its share of ads over time.
        </EmptyState>
      ) : (
        <div className={styles.board}>
          <section aria-label="Chart" className="min-w-0 md:pr-4">
            {broken.length > 0 && (
              <p data-testid="chart-key" className="pb-2 text-sm text-ink-2">
                <span aria-hidden="true" className={styles.keyComplete} /> Complete months.{" "}
                <span
                  aria-hidden="true"
                  className={lines.length > MAX_AREAS ? styles.keyMarks : styles.keyPartial}
                />{" "}
                At least{lines.length > MAX_AREAS && ", by year"}: ad texts lost, the true share is
                above.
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
              periods={periods}
            />
            {broken.length > 0 && (
              <p
                data-testid="today-why"
                className="ml-auto max-w-xs pt-1 text-right text-xs text-ink-2"
              >
                Today’s ad texts are complete. “At least” months lost text: their true shares were
                higher than drawn.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
              <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={months[from]!.month === p.a && months[to]!.month === p.b}
                    onClick={() => setPeriod(p.a, p.b)}
                    className="min-h-11 rounded-control border border-edge px-3 text-sm text-ink-2 hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                {(["From", "To"] as const).map((end) => (
                  <label key={end} className="flex items-center gap-1.5 text-sm font-semibold">
                    {end}
                    <select
                      className={styles.select}
                      value={months[end === "From" ? from : to]!.month}
                      onChange={(e) => {
                        const value = e.target.value;
                        const a = months[from]!.month;
                        const b = months[to]!.month;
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
            </div>
          </section>
          <div className="mt-4 md:row-span-2 md:mt-0 md:pl-5">
            {/* No month is shown until one is picked: an old month must not pass for today. */}
            {cursor === picked ? (
              <Readout
                months={months}
                range={[from, to]}
                lines={lines}
                cursor={cursor}
                onCursor={setPicked}
                liveAds={data.liveAds}
              />
            ) : (
              <div data-testid="month-hint" className="max-w-prose text-sm text-ink-2">
                <p className="mb-2">
                  Point at the chart, tap it or use its arrow keys to read one month.
                </p>
                <Button onClick={() => setPicked(cursor)}>Read a month</Button>
              </div>
            )}
          </div>
          <div className="mt-4 min-w-0 pb-2 md:pr-6">
            {broken.length > 0 && (
              <div data-testid="source-note" className="max-w-prose">
                <h3 className="font-semibold">Why some months are only floors</h3>
                <p className="mt-1 text-sm text-ink-2">
                  The public archive has lost whole sentences from ad texts (
                  {broken
                    .map(
                      (s) =>
                        `${monthName(months[s.from]!.month)} to ${monthName(months[s.to]!.month)}`,
                    )
                    .join(" and ")}
                  ), so those shares are minimums, never joined to the lines.
                </p>
                <p data-testid="month-counts" className="mt-2 text-sm text-ink-2">
                  <Metric id="trend.months.status" params={{ status: "ok" }} value={counts.ok} />{" "}
                  months are complete and{" "}
                  <Metric
                    id="trend.months.status"
                    params={{ status: "partial" }}
                    value={counts.partial}
                  />{" "}
                  incomplete
                  {counts.gap > 0 && (
                    <>
                      , with{" "}
                      <Metric
                        id="trend.months.status"
                        params={{ status: "gap" }}
                        value={counts.gap}
                      />{" "}
                      without data
                    </>
                  )}
                  , <Metric id="trends.ads" value={counts.ads} /> ads in all. An employer&apos;s
                  repeated copies of an ad within a month count once.
                </p>
                <Link
                  href="/methods"
                  className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                >
                  How we checked this
                </Link>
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
