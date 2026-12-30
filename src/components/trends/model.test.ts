import { describe, expect, it } from "vitest";
import {
  assignSlots,
  axis,
  comparablePeriods,
  defaultSkills,
  leadingRiser,
  fold,
  pickMovers,
  scaleTop,
  periodName,
  periodShare,
  shortPeriodName,
  yearlyFloors,
  defaultCursor,
  parseSelection,
  periodRange,
  points,
  segments,
  spans,
  spread,
  toSearch,
  type Month,
  type Series,
  clearOfMarks,
} from "./model";

/** Hand-written months: o = complete, p = incomplete, g = gap. */
const months = (kinds: string): Month[] =>
  [...kinds].map((k, i) => ({
    month: `2020-${String(i + 1).padStart(2, "0")}`,
    status: k === "o" ? "ok" : k === "p" ? "partial" : "gap",
    reason: k === "o" ? null : "why",
    total: k === "g" ? null : 100,
  }));

const series = (ads: (number | null)[]): Series => ({ slug: "go", name: "Go", ads });

describe("lines", () => {
  const drawn = (kinds: string, ads: (number | null)[]) =>
    segments(series(ads), months(kinds), 0, kinds.length - 1).map((s) =>
      s.points.map((p) => p.index),
    );

  it("break at a gap instead of dropping to zero", () => {
    expect(drawn("oogoo", [1, 2, null, 3, 4])).toEqual([
      [0, 1],
      [3, 4],
    ]);
  });

  it("never join a complete month to an incomplete one", () => {
    expect(drawn("ooppoo", [9, 9, 4, 4, 9, 9])).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
  });

  it("keep a lone month and a real zero", () => {
    expect(drawn("pgp", [0, null, 5])).toEqual([[0], [2]]);
  });

  it("group months by quality inside the period asked for", () => {
    expect(spans(months("oppgo"), 1, 4)).toEqual([
      { status: "partial", from: 1, to: 2 },
      { status: "gap", from: 3, to: 3 },
      { status: "ok", from: 4, to: 4 },
    ]);
  });
});

describe("periods", () => {
  it("compare only complete periods, the first with the latest", () => {
    expect(comparablePeriods(months("oopopp"))).toEqual({
      before: { from: "2020-01", to: "2020-02", months: 2 },
      after: { from: "2020-04", to: "2020-04", months: 1 },
    });
    expect(comparablePeriods(months("oopp"))).toBeNull();
  });

  it("fall back to the whole history when the range makes no sense", () => {
    const m = months("oooo");
    expect(periodRange(m, "2020-02", "2020-03")).toEqual([1, 2]);
    expect(periodRange(m, "2020-03", "2020-02")).toEqual([0, 3]);
    expect(periodRange(m, "2031-01", null)).toEqual([0, 3]);
    expect(periodRange(m, null, "2019-01")).toEqual([0, 3]);
  });

  it("point the readout at the latest complete month", () => {
    expect(defaultCursor(months("oopp"), 0, 3)).toBe(1);
    expect(defaultCursor(months("oppg"), 1, 3)).toBe(2);
    expect(defaultCursor(months("gg"), 0, 1)).toBe(1);
  });
});

describe("selection", () => {
  const defaults = defaultSkills(null);
  const known = new Set(["java", "javascript", "python", "react", "go", "rust", "sql"]);

  it("reads skills and months from the URL and drops what it does not know", () => {
    expect(parseSelection({ skills: "go,nope,go,rust", from: "2020-13" }, known, defaults)).toEqual(
      {
        skills: ["go", "rust"],
        from: null,
        to: null,
        byMonth: false,
        minimums: false,
      },
    );
    expect(parseSelection({ min: "1" }, known, defaults).minimums).toBe(true);
    // A period, the minimums and the older `all=1` all mean the months.
    for (const params of [{ view: "month" }, { all: "1" }, { min: "1" }, { to: "2019-12" }]) {
      expect(parseSelection(params, known, defaults).byMonth).toBe(true);
    }
    expect(parseSelection({}, known, defaults).skills).toEqual(defaults);
    expect(parseSelection({ skills: "" }, known, defaults).skills).toEqual([]);
    expect(parseSelection({ skills: [...known].join() }, known, defaults).skills).toHaveLength(6);
  });

  it("writes the shortest URL that means the same", () => {
    expect(
      toSearch(
        { skills: defaults, from: null, to: null, byMonth: false, minimums: false },
        defaults,
      ),
    ).toBe("");
    expect(
      toSearch({ skills: [], from: "2020-01", to: null, byMonth: true, minimums: true }, defaults),
    ).toBe("?skills=&from=2020-01&min=1");
    expect(
      toSearch(
        { skills: defaults, from: null, to: null, byMonth: true, minimums: false },
        defaults,
      ),
    ).toBe("?view=month");
  });

  it("keeps each skill's mark when another leaves", () => {
    const first = assignSlots(new Map(), ["a", "b", "c"]);
    const next = assignSlots(first, ["a", "c", "d"]);
    expect([...next]).toEqual([
      ["a", 0],
      ["c", 2],
      ["d", 1],
    ]);
  });
});

describe("the finding the page opens with", () => {
  const m = (slug: string, before: number, today: number) => ({ slug, before, today });

  it("is the largest multiple among skills common enough in both periods", () => {
    const movers = [
      m("tiny-base", 0.001, 0.09), // 90 times, from almost nothing
      m("still-rare", 0.01, 0.04),
      m("big-points", 0.2, 0.4),
      m("fastest", 0.02, 0.08),
    ];
    expect(leadingRiser(movers)?.slug).toBe("fastest");
    expect(leadingRiser([m("fell", 0.2, 0.1)])).toBeNull();
  });

  it("is among the few lines the chart starts with", () => {
    expect(defaultSkills("rust")).toEqual(["rust", "java", "python"]);
    expect(defaultSkills("python")).toEqual(["python", "java"]);
    expect(defaultSkills(null)).toEqual(["java", "python"]);
  });

  it("is said in words that never exceed the figure", () => {
    expect([9.35, 9.99, 2, 40.3, 1.79].map(fold)).toEqual([
      "ninefold",
      "ninefold",
      "twofold",
      "40-fold",
      "1.7-fold",
    ]);
  });

  it("heads the rises, ahead of skills that gained more points", () => {
    const m = (slug: string, change: number) => ({ slug, change });
    const movers = [m("python", 0.12), m("kubernetes", 0.09), m("java", -0.06), m("css", -0.07)];
    const { rose, fell } = pickMovers(movers, "kubernetes");
    expect(rose.map((r) => r.slug)).toEqual(["python", "kubernetes"]);
    expect(fell.map((r) => r.slug)).toEqual(["css", "java"]);
  });

  it("shares one scale, ending on a tenth", () => {
    expect([0.309, 0.3, 0].map(scaleTop)).toEqual([0.4, 0.3, 0.1]);
  });
});

describe("the complete periods beside the chart", () => {
  const months = ["2019-11", "2019-12", "2020-01"].map((month, i) => ({
    month,
    status: i < 2 ? ("ok" as const) : ("partial" as const),
    reason: null,
    total: i < 2 ? 100 + i * 100 : 100,
  }));

  it("pool the complete months of a period and no others", () => {
    const series = { slug: "go", name: "Go", ads: [10, 50, 90] };
    expect(periodShare(series, months, { from: "2019-01", to: "2020-12" })).toBeCloseTo(0.2, 12);
    expect(periodShare(series, months, { from: "2020-01", to: "2020-12" })).toBeNull();
  });

  it("are named by their months, once per year", () => {
    expect(shortPeriodName({ from: "2022-08", to: "2022-12" })).toBe("Aug–Dec 2022");
    expect(shortPeriodName({ from: "2016-01", to: "2019-12" })).toBe("2016 to 2019");
  });
});

describe("incomplete months as floors", () => {
  const months = ["2020-11", "2020-12", "2021-01", "2021-02", "2021-03"].map((month) => ({
    month,
    status: "partial" as const,
    reason: null,
    total: 100,
  }));
  const series = { slug: "go", name: "Go", ads: [10, 30, 3, 6, 9] };

  it("is one pooled floor a year", () => {
    const [run] = segments(series, months, 0, 4);
    const floors = yearlyFloors(run!.points, months);
    expect(floors.map((f) => [f.first, f.last])).toEqual([
      [0, 1],
      [2, 4],
    ]);
    expect(floors[0]!.share).toBeCloseTo(0.2, 12);
    expect(floors[1]!.share).toBeCloseTo(0.06, 12);
  });

  it("names whole years as years", () => {
    expect(periodName({ from: "2016-01", to: "2019-12" })).toBe("2016 to 2019");
    expect(periodName({ from: "2022-08", to: "2022-12" })).toBe("Aug 2022 to Dec 2022");
  });
});

describe("drawing", () => {
  it("fits the axis to the shares, rounded up to at most six steps", () => {
    expect(axis(0.105).max).toBe(0.12);
    expect(axis(0.078).max).toBe(0.08);
    expect(axis(0.194)).toEqual({ max: 0.2, ticks: [0, 0.05, 0.1, 0.15, 0.2] });
    expect(axis(0).max).toBe(0.01);
  });

  it("moves colliding labels apart and keeps them inside", () => {
    const placed = spread([0.99, 0.5, 0.99], 0.1, 0, 1);
    expect(placed[1]).toBe(0.5);
    expect(placed[2]).toBe(1);
    expect(placed[0]).toBeCloseTo(0.9);
  });

  it("signs a change in percentage points", () => {
    expect(points(0.0951)).toBe("+9.5");
    expect(points(-0.042)).toBe("−4.2");
  });
});

describe("clearOfMarks", () => {
  it("keeps every label off every mark and off the other labels, in order", () => {
    const marks = [0.5, 0.52, 0.54, 0.9];
    const at = clearOfMarks(marks, 0.06, 0.05);
    for (const [i, y] of at.entries()) {
      for (const m of marks) expect(Math.abs(y - m)).toBeGreaterThanOrEqual(0.05 - 1e-6);
      if (i) expect(y - at[i - 1]!).toBeGreaterThanOrEqual(0.06 - 1e-6);
    }
  });

  it("leaves labels at their marks where there is no room for all", () => {
    expect(clearOfMarks([0.1, 0.2, 0.3], 0.5, 0.3)).toEqual([0.1, 0.2, 0.3]);
  });
});
