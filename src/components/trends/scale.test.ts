import { describe, expect, it } from "vitest";
import { monthAt, monthsBetween, timeScale } from "./scale";

const run = (status: string, from: number, to: number) => ({ status, from, to });
// Jan 2016 to Sep 2026: four measured years, lost, five measured months, lost.
const runs = [run("ok", 0, 47), run("partial", 48, 78), run("ok", 79, 83), run("partial", 84, 128)];

describe("the time axis", () => {
  it("gives every month the same width, to today", () => {
    const { closed, regions, place } = timeScale(runs, 3);
    expect(closed).toBe(false);
    expect(regions.map((r) => r.width)).toEqual([48, 31, 5, 45].map((n) => `${(n / 132) * 100}%`));
    expect(place(48, 0)).toBe(`calc(${regions[1]!.left} + ${regions[1]!.width} * 0)`);
    expect(monthsBetween("2026-09", "2026-12")).toBe(3);
    expect(monthsBetween("2015-12", "2016-01")).toBe(1);
  });

  it("closes up the lost stretches and shares the rest among the measured ones", () => {
    const { closed, regions } = timeScale(runs, 0, true);
    expect(closed).toBe(true);
    expect(regions.map((r) => r.width)).toEqual([
      `calc((100% - 2 * var(--band-width)) - max(var(--run-width), (100% - 2 * var(--band-width)) * ${5 / 53}))`,
      "var(--band-width)",
      `max(var(--run-width), (100% - 2 * var(--band-width)) * ${5 / 53})`,
      "var(--band-width)",
    ]);
    expect(regions[0]!.left).toBe("0%");
  });

  it("stays straight where nothing is lost, or nothing is measured", () => {
    expect(timeScale([runs[0]!], 0, true).closed).toBe(false);
    expect(timeScale([runs[3]!], 0, true).closed).toBe(false);
  });

  it("finds the month under the pointer, and the last one past the runs", () => {
    const boxes = [
      { from: 0, to: 47, left: 0, width: 480 },
      { from: 48, to: 78, left: 480, width: 28 },
    ];
    expect(monthAt(-5, boxes)).toBe(0);
    expect(monthAt(245, boxes)).toBe(24);
    expect(monthAt(480, boxes)).toBe(48);
    expect(monthAt(507.9, boxes)).toBe(78);
    expect(monthAt(900, boxes)).toBe(78);
  });
});
