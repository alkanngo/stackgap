import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrendsData } from "@/app/trends/data";
import { TrendsView } from "./view";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("skills=go"),
}));

afterEach(cleanup);

/** Hand-written input: today's history has no gap month, so the gap is made here. */
const data: TrendsData = {
  months: [
    { month: "2020-01", status: "ok", reason: null, total: 100 },
    { month: "2020-02", status: "ok", reason: null, total: 100 },
    { month: "2020-03", status: "gap", reason: "no Data/IT ads in the source", total: null },
    { month: "2020-04", status: "partial", reason: "sentences are missing", total: 100 },
    { month: "2020-05", status: "partial", reason: "sentences are missing", total: 100 },
  ],
  series: [{ slug: "go", name: "Go", ads: [10, 12, null, 4, 5] }],
  counts: { ok: 2, partial: 2, gap: 1, ads: 400 },
  live: { go: 0.11 },
  liveAds: 100,
  comparison: null,
  movers: [],
  historical: [],
};

const view = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TrendsView
        data={data}
        skills={[{ slug: "go", name: "Go", category: "languages", ads: 1 }]}
      />
    </QueryClientProvider>,
  );

describe("a month without data", () => {
  it("is a hole in the line, not a zero", () => {
    const { container } = view();
    const paths = [...container.querySelectorAll('[data-line="go"] path')];
    expect(paths.map((p) => p.getAttribute("data-status"))).toEqual(["ok", "partial"]);
    // Five months, so their centres are at 10, 30, 50, 70 and 90: nothing is drawn at 50.
    expect(paths.map((p) => p.getAttribute("d")!.match(/[ML][\d.]+/g))).toEqual([
      ["M10", "L30"],
      ["M70", "L90"],
    ]);
  });

  it("is explained with its reason, in the list and in the readout", () => {
    view();
    expect(screen.getByTestId("gap-list").textContent).toBe(
      "No line for Mar 2020: no Data/IT ads in the source.",
    );
    const slider = screen.getByRole("slider");
    // Starts on the latest complete month.
    expect(slider.getAttribute("aria-valuetext")).toBe("Feb 2020, complete texts. Go 12.0%");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuetext")).toBe("Mar 2020, no data. Go no data");
    expect(screen.getByTestId("month-status").textContent).toContain(
      "no Data/IT ads in the source",
    );
    fireEvent.keyDown(slider, { key: "End" });
    expect(slider.getAttribute("aria-valuetext")).toBe(
      "May 2020, incomplete texts, shares are minimums. Go 5.0%",
    );
  });
});
