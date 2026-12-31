/** Everything the prose of /methods reads from the database, in one place. */
import { getSql } from "@/db/client";
import { SOURCES } from "@/contract";
import type { MetricParams } from "@/lib/metrics/bind";
import { runMetric, runMetrics } from "@/lib/metrics/run";
import { fieldModel, offeredStep } from "@/field/summary";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { getFieldPayload } from "@/server/field";
import { findJob, findJobSkills } from "@/server/jobs";
import { loadLiveAds } from "@/server/live-ads";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import { findExampleAd } from "./worked-example";

const count = async (id: string, params?: MetricParams) => Number(await runMetric(id, params));

export async function loadMethodsData() {
  const stack = [...EXAMPLE_SKILLS];
  const [ads, totals] = await Promise.all([
    loadLiveAds(getSql()),
    runMetrics([
      "ads.live",
      "ads.scored",
      "ads.unscored",
      "companies.live",
      "skills.tracked",
      "trends.months",
      "trends.ads",
      "live.window.days",
      "ads.live.outside",
    ]),
  ]);
  // the step / names, by the same function over the same payload
  const payload = await getFieldPayload(getSql());
  const offered = offeredStep(payload, fieldModel(payload, stack));
  const step = offered?.skills.map((i) => payload.skills[i]!);
  const [first, second] = step?.map((s) => s.slug) ?? [];
  const exampleId = await findExampleAd(getSql(), stack);
  const example = ads.find((ad) => ad.id === exampleId);

  const sources = await Promise.all(
    SOURCES.map(async (source) => ({
      source,
      ads: await count(`ads.live.${source}`),
      boards: source === "platsbanken" ? null : await count("boards.live.source", { source }),
      last: await runMetric("ingest.last.source", { source }),
    })),
  );

  return {
    stack,
    totals: {
      live: Number(totals["ads.live"]),
      scored: Number(totals["ads.scored"]),
      unscored: Number(totals["ads.unscored"]),
      companies: Number(totals["companies.live"]),
      tracked: Number(totals["skills.tracked"]),
      months: Number(totals["trends.months"]),
      historical: Number(totals["trends.ads"]),
      /** Null before the first ingest. */
      windowDays: totals["live.window.days"] === null ? null : Number(totals["live.window.days"]),
      outside: Number(totals["ads.live.outside"]),
    },
    sources,
    names: new Map(TAXONOMY.map((s) => [s.slug, s.name])),
    example: example && {
      ad: example,
      // what the ad says of each skill, for the list under its bar
      language: (await findJob(example.id))?.language ?? null,
      quotes: new Map(
        (await findJobSkills([example.id])).get(example.id)?.map((s) => [s.slug, s.snippet]),
      ),
      percent: await count("job.match", { id: example.id, skills: stack }),
    },
    over: await count("stack.over", { skills: stack }),
    next: step && {
      name: step.map((s) => s.name).join(" and "),
      metric: second
        ? { id: "stack.pair", params: { skills: stack, first: first!, second } }
        : { id: "stack.moved", params: { skills: stack, skill: first! } },
      moved: second
        ? await count("stack.pair", { skills: stack, first: first!, second })
        : await count("stack.moved", { skills: stack, skill: first! }),
    },
  };
}
