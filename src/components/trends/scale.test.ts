import { describe, expect, it } from "vitest";
import type { Span } from "./model";
import { BREAK, timeScale } from "./scale";

const runs: Span[] = [
  { status: "ok", from: 0, to: 47 },
  { status: "partial", from: 48, to: 78 },
  { status: "ok", from: 79, to: 83 },
  { status: "partial", from: 84, to: 128 },
];

describe("the time axis with lost periods cut out", () => {
  const scale = timeScale(runs, true);
  // 53 complete months share what two breaks leave of 594 px: 10 px each.
  const width = 530 + 2 * BREAK;

  it("gives the complete months the width and each lost period one break", () => {
    expect(scale.stretches).toEqual([
      { from: 0, to: 47 },
      { from: 79, to: 83 },
    ]);
    expect(scale.breaks.map((b) => [b.from, b.to])).toEqual([
      [48, 78],
      [84, 128],
    ]);
  });

  it("still finds every one of the months under the pointer", () => {
    expect(scale.monthAt(0, width)).toBe(0);
    expect(scale.monthAt(475, width)).toBe(47);
    expect(scale.monthAt(480, width)).toBe(48);
    expect(scale.monthAt(480 + BREAK - 0.1, width)).toBe(78);
    expect(scale.monthAt(480 + BREAK + 1, width)).toBe(79);
    expect(scale.monthAt(width - 0.1, width)).toBe(128);
    expect(scale.monthAt(width + 40, width)).toBe(128);
  });

  it("is the plain axis with nothing cut out, or nothing complete to show", () => {
    const whole = timeScale(runs, false);
    expect(whole.breaks).toEqual([]);
    expect(whole.stretches).toEqual([{ from: 0, to: 128 }]);
    expect(whole.at(129)).toBe("100%");
    expect(timeScale([runs[1]!], true).breaks).toEqual([]);
  });
});
