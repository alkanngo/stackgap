import { describe, expect, it } from "vitest";
import type { Span } from "./model";
import { GAP, timeScale } from "./scale";

const runs: Span[] = [
  { status: "ok", from: 0, to: 47 },
  { status: "partial", from: 48, to: 78 },
  { status: "ok", from: 79, to: 83 },
  { status: "partial", from: 84, to: 128 },
];

describe("the time axis in panels", () => {
  const scale = timeScale(runs, true);
  // The short panel counts as a year: 60 parts share what two spaces leave of 656 px, 10 px each.
  const width = 600 + 2 * GAP;

  it("gives each complete period its own stretch, the short one room to be read", () => {
    expect(scale.stretches).toEqual([
      { from: 0, to: 47 },
      { from: 79, to: 83 },
    ]);
    expect(scale.lost.map((s) => [s.from, s.to])).toEqual([
      [48, 78],
      [84, 128],
    ]);
    expect(scale.at(84)).toBe(`calc((100% - ${2 * GAP}px) * 1 + ${GAP}px)`);
  });

  it("still finds every one of the months under the pointer", () => {
    expect(scale.monthAt(0, width)).toBe(0);
    expect(scale.monthAt(475, width)).toBe(47);
    expect(scale.monthAt(480, width)).toBe(48);
    expect(scale.monthAt(480 + GAP - 0.1, width)).toBe(78);
    expect(scale.monthAt(480 + GAP + 1, width)).toBe(79);
    expect(scale.monthAt(width - 0.1, width)).toBe(128);
    expect(scale.monthAt(width + 40, width)).toBe(128);
  });

  it("is one plain axis when asked for, or with nothing complete to show", () => {
    const whole = timeScale(runs, false);
    expect(whole.panels).toBe(false);
    expect(whole.stretches).toEqual([{ from: 0, to: 128 }]);
    expect(whole.at(129)).toBe("100%");
    expect(timeScale([runs[1]!], true).panels).toBe(false);
  });
});
