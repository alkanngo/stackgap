// Made-up counts. A quarter that was not over when read is marked; one that was is not.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { HnChart } from "./hn-chart";
import { HnReadout } from "./hn-readout";

afterEach(cleanup);

const quarters = [
  { quarter: "2026-Q3", threads: 3, ads: 20 },
  { quarter: "2026-Q4", threads: 3, ads: 10 },
];
const props = { quarters, lines: [], cursor: 1, onCursor: () => {} };

describe("the newest quarter", () => {
  test("read on its last day it is said and drawn as not over", () => {
    render(
      <>
        <HnChart {...props} readOn="2026-12-31" still={new Set()} />
        <HnReadout {...props} readOn="2026-12-31" />
      </>,
    );
    expect(screen.getByTestId("unfinished").textContent?.trim()).toBe(
      "Dashed: Q4 2026 is not over yet.",
    );
    expect(screen.getByTestId("quarter-posts").textContent).toContain(
      "The quarter is not over yet.",
    );
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toMatch(
      /^Q4 2026, not over yet, 10 posts/,
    );
    expect(document.querySelector("[data-bar='2026-Q4']")?.hasAttribute("data-unfinished")).toBe(
      true,
    );
  });

  test("read after its end it is not", () => {
    render(
      <>
        <HnChart {...props} readOn="2027-01-01" still={new Set()} />
        <HnReadout {...props} readOn="2027-01-01" />
      </>,
    );
    expect(screen.queryByTestId("unfinished")).toBeNull();
    expect(screen.getByTestId("quarter-posts").textContent).not.toContain("not over");
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toMatch(/^Q4 2026, 10 posts/);
  });
});
