import { countsForAdvice } from "./advice";
import { describe, expect, it } from "vitest";
import {
  HALF_WEIGHT,
  fieldPayloadSchema,
  matchResultSchema,
  nextBestSkillSchema,
} from "../../contract";
import {
  HALF_WEIGHTS,
  adResult,
  createFieldIndex,
  describeSummary,
  histogram,
  isOver,
  nextBestSkill,
  previewSkill,
  scoreAd,
  scoreAll,
  skillAdCounts,
  summarize,
  topNextSkills,
  type AdSkill,
} from "./index";
import { fieldOf, random, randomAds } from "./fixtures";

const req = (...slugs: string[]): AdSkill[] =>
  slugs.map((slug) => ({ slug, requirement: "required" }));

describe("scoreAd", () => {
  it("uses the contract's half-weights", () => {
    expect(HALF_WEIGHTS).toEqual(HALF_WEIGHT);
    const result = scoreAd(
      [
        { slug: "a", requirement: "required" },
        { slug: "b", requirement: "unknown" },
        { slug: "c", requirement: "preferred" },
      ],
      new Set(["b", "c"]),
    );
    expect(result).toEqual({
      have: 5,
      total: 9,
      skillCount: 3,
      scored: true,
      over: false,
      ratio: 5 / 9,
    });
    expect(matchResultSchema.parse(result)).toEqual(result);
  });

  it("is over at exactly 70 %", () => {
    const skills = req("a", "b", "c", "d", "e", "f", "g", "h", "i", "j");
    expect(scoreAd(skills, new Set("abcdefg"))).toMatchObject({ have: 28, total: 40, over: true });
    expect(scoreAd(skills, new Set("abcdef")).over).toBe(false);
    expect(isOver(7, 10)).toBe(true);
    expect(isOver(69, 99)).toBe(false);
    expect(isOver(70, 100)).toBe(true);
    expect(isOver(0, 0)).toBe(false);
  });

  it("gives no score to ads with fewer than two skills", () => {
    expect(scoreAd(req("a"), new Set(["a"]))).toMatchObject({
      scored: false,
      over: false,
      ratio: null,
    });
    expect(scoreAd([], new Set(["a"]))).toMatchObject({ total: 0, scored: false, over: false });
  });

  it("scores zero with an empty stack", () => {
    expect(scoreAd(req("a", "b"), new Set())).toMatchObject({ have: 0, ratio: 0, over: false });
  });
});

/** One ad naming four skills, the fewest that advice counts. */
const full = createFieldIndex(
  fieldOf(
    ["a", "b", "e", "f"],
    [
      [
        ["a", "required"],
        ["b", "required"],
        ["e", "preferred"],
        ["f", "preferred"],
      ],
    ],
  ),
);

const field = fieldOf(
  ["a", "b", "c", "d"],
  [
    [
      ["a", "required"],
      ["b", "required"],
    ],
    [
      ["a", "required"],
      ["c", "preferred"],
    ],
    [["d", "required"]],
    [],
  ],
);

describe("field scoring", () => {
  const index = createFieldIndex(field);

  it("accepts a payload that satisfies the contract", () => {
    const ads = ["1", "2", "3", "4"];
    expect(() =>
      fieldPayloadSchema.parse({
        ...field,
        v: 2,
        regions: [0, 0, 0, 0],
        languageCodes: [],
        languages: [-1, -1, -1, -1],
        window: { days: 45, since: "2025-11-17T00:00:00Z", until: "2026-01-01T00:00:00Z" },
        generatedAt: "2026-01-01T00:00:00Z",
        ids: ads,
        titles: ads,
        companies: ads,
        sources: [0, 0, 0, 0],
        workplaces: [0, 0, 0, 0],
      }),
    ).not.toThrow();
  });

  it("counts scored, unscored, over and short", () => {
    const scores = scoreAll(index, ["a", "d", "not-a-skill"]);
    expect([...scores.have]).toEqual([4, 4, 4, 0]);
    expect([...scores.over]).toEqual([0, 0, 0, 0]);
    expect(scores.counts).toEqual({ scored: 2, unscored: 2, over: 0, short: 2 });
    expect(adResult(index, scores, 2)).toMatchObject({ skillCount: 1, scored: false, ratio: null });
    expect(skillAdCounts(index)).toEqual([2, 1, 1, 1]);
  });

  it("previews the ads that would cross up", () => {
    const preview = previewSkill(full, ["a", "e"], "b");
    expect([...preview.crossing]).toEqual([0]);
    expect(preview.adsMoved).toBe(1);
    expect(preview.totalGain).toBeCloseTo(1 / 3, 9);
    expect(previewSkill(full, ["a", "e"], "a").adsMoved).toBe(0);
    expect(previewSkill(full, ["a", "e"], "zzz").crossing).toHaveLength(0);
    // The only ad asking for d has one skill, so d moves nothing.
    expect(previewSkill(index, [], "d")).toMatchObject({ adsMoved: 0, totalGain: 0 });
    // and b would take the ad naming two over the line, which no offer counts
    expect(previewSkill(index, ["a"], "b")).toMatchObject({ adsMoved: 0, totalGain: 0 });
  });

  it("names the next best skill", () => {
    const next = nextBestSkill(full, ["a", "e"]);
    expect(next).toMatchObject({ slug: "b", name: "B", adsMoved: 1, basis: "line" });
    expect(next!.totalGain).toBeCloseTo(1 / 3, 9);
    expect(nextBestSkillSchema.parse(next)).toEqual(next);
  });

  it("falls back to the largest gain when no single skill moves an ad", () => {
    // Nothing owned: one skill gives at most a third of an ad.
    expect(nextBestSkill(full, [])).toMatchObject({ slug: "a", adsMoved: 0, basis: "gain" });
    expect(describeSummary(summarize(full, []))).toContain(
      "No single skill moves an ad over the line. A gives the largest gain",
    );
  });

  it("breaks ties by total gain, then slug", () => {
    const required = (...slugs: string[]) =>
      slugs.map((slug): [string, "required"] => [slug, "required"]);
    const tied = createFieldIndex(
      fieldOf(
        ["z", "y", "x", "p", "q"],
        [required("z", "y", "p", "q"), required("x", "y", "p", "q")],
      ),
    );
    // Nothing moves; p, q and y are asked for twice, so they have the largest gain: by name then.
    expect(nextBestSkill(tied, [])).toMatchObject({ slug: "p", adsMoved: 0 });
    expect(nextBestSkill(tied, ["p"])).toMatchObject({ slug: "q", adsMoved: 0 });
    // x and z are equal on both counts.
    expect(topNextSkills(tied, ["y", "p"], 3).map((s) => [s.slug, s.adsMoved])).toEqual([
      ["q", 2],
      ["x", 1],
      ["z", 1],
    ]);
    expect(nextBestSkill(tied, ["y", "p", "q"])).toMatchObject({ slug: "x", adsMoved: 0 });
  });

  it("returns null when nothing can change", () => {
    expect(nextBestSkill(index, ["a", "b", "c", "d"])).toBeNull();
    expect(nextBestSkill(createFieldIndex(fieldOf([], [])), [])).toBeNull();
    expect(describeSummary(summarize(index, ["a", "b", "c", "d"]))).toBe(
      "With 4 skills, 2 of 2 scored ads are over the 70% line and 0 are short of it. " +
        "2 ads have no score because they list fewer than 2 skills. " +
        "No further skill would change a score.",
    );
  });

  it("builds a histogram whose upper buckets are the ads over the line", () => {
    const scores = scoreAll(index, ["a", "b"]);
    expect(histogram(index, scores)).toEqual([0, 0, 0, 0, 0, 0, 1, 0, 0, 1]);
    expect(summarize(index, ["a"])).toMatchObject({ liveAds: 4, mySkills: 1, over: 0 });
  });
});

describe("agreement with brute force on random fields", () => {
  const slugs = Array.from({ length: 12 }, (_, i) => `s${String(i).padStart(2, "0")}`);
  // Least common multiple of 1..24, the largest total here: gains become exact integers.
  const LCM = 5354228880;

  it.each(Array.from({ length: 300 }, (_, seed) => seed))("seed %i", (seed) => {
    const next = random(seed);
    // Few skills and small ads make ties common.
    const ads = randomAds(next, slugs, 1 + Math.floor(next() * 40), 1 + Math.floor(next() * 6));
    const mine = slugs.filter(() => next() < 0.35);
    const index = createFieldIndex(fieldOf(slugs, ads));

    const slow = (owned: readonly string[]) =>
      ads.map((ad) =>
        scoreAd(
          ad.map(([slug, requirement]) => ({ slug, requirement })),
          new Set(owned),
        ),
      );
    const now = slow(mine);
    const scores = scoreAll(index, mine);
    expect(now.map((_, i) => adResult(index, scores, i))).toEqual(now);
    expect(scores.counts.over).toBe(now.filter((r) => r.over).length);
    const upper = histogram(index, scores).slice(7);
    expect(upper.reduce((a, b) => a + b)).toBe(scores.counts.over);

    const candidates = slugs
      .filter((slug) => !mine.includes(slug))
      .map((slug) => {
        const then = slow([...mine, slug]);
        const crossing = then.flatMap((r, i) => (r.over && !now[i]!.over ? [i] : []));
        // while nothing matches, only ads that name one of the stack count
        const advice = (i: number) => ({
          pair: false,
          matches: scores.counts.over,
          owned: mine.length,
          skillCount: ads[i]!.length,
        });
        // and only ads naming four skills or more (SPEC 11.4)
        const counted = crossing.filter((i) => ads[i]!.length >= 4);
        const gain = then.reduce(
          (sum, r, i) =>
            r.scored && countsForAdvice(now[i]!.have, advice(i))
              ? sum + (r.have - now[i]!.have) * (LCM / r.total)
              : sum,
          0,
        );
        expect([...previewSkill(index, mine, slug, scores).crossing]).toEqual(counted);
        return { slug, adsMoved: counted.length, gain };
      })
      .filter((c) => c.gain > 0)
      .sort((a, b) => b.adsMoved - a.adsMoved || b.gain - a.gain || a.slug.localeCompare(b.slug));

    const best = candidates[0];
    const fast = nextBestSkill(index, mine, scores);
    if (!best) {
      expect(fast).toBeNull();
      return;
    }
    expect(fast).toMatchObject({
      slug: best.slug,
      adsMoved: best.adsMoved,
      basis: best.adsMoved > 0 ? "line" : "gain",
    });
    expect(fast!.totalGain).toBeCloseTo(best.gain / LCM, 9);
  });
});
