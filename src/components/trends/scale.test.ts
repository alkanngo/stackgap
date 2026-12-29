import { describe, expect, it } from "vitest";
import { columns, monthInColumns, monthsBetween, timeScale } from "./scale";

describe("the time axis", () => {
  // Jan 2016 to Sep 2026, and the three months from there to the end of the year.
  const scale = timeScale(0, 128, 3);

  it("gives every month the same width, to today", () => {
    expect(scale.units).toBe(132);
    expect(scale.at(0)).toBe("0%");
    expect(scale.at(66)).toBe("50%");
    expect(scale.at(132)).toBe("100%");
    expect(monthsBetween("2026-09", "2026-12")).toBe(3);
    expect(monthsBetween("2015-12", "2016-01")).toBe(1);
  });

  it("finds the month under the pointer, and the last one past the history", () => {
    expect(scale.monthAt(0, 1320)).toBe(0);
    expect(scale.monthAt(485, 1320)).toBe(48);
    expect(scale.monthAt(1285, 1320)).toBe(128);
    expect(scale.monthAt(1319, 1320)).toBe(128);
    expect(scale.monthAt(-5, 1320)).toBe(0);
    expect(timeScale(12, 23).monthAt(0, 100)).toBe(12);
  });
});

describe("the complete periods as columns", () => {
  const two = [
    { from: 0, to: 47 },
    { from: 79, to: 83 },
  ];

  it("gives the longest what the short one and the two spaces leave", () => {
    const [main, short] = columns(two);
    const rest = "100% - 2 * var(--gap) - 1 * var(--short)";
    expect(main).toMatchObject({ left: "0%", width: `calc(${rest})` });
    expect(short).toMatchObject({
      left: `calc((${rest}) + var(--gap))`,
      width: "calc(var(--short))",
    });
  });

  it("finds a month in the column under the pointer, or in the nearest", () => {
    const shown = [
      { ...two[0]!, left: 0, right: 480 },
      { ...two[1]!, left: 500, right: 550 },
    ];
    expect([0, 479, 484, 496, 505, 900].map((x) => monthInColumns(x, shown))).toEqual([
      0, 47, 47, 79, 79, 83,
    ]);
  });
});
