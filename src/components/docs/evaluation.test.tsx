import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { Evaluation } from "./evaluation";

afterEach(cleanup);

// Made-up figures: unit test input only.
const summary = {
  precision: 0.5,
  recall: 0.25,
  n: 4,
  precisionInterval: { low: 0.4, high: 0.6 },
  recallInterval: null,
  extractorVersion: EXTRACTOR_VERSION,
  date: "2026-01-02",
};

describe("Evaluation", () => {
  it("says so while nothing has been measured, and that the labels are AI-made", () => {
    render(<Evaluation quality={{ summary: null, results: null }} />);
    expect(screen.getAllByText("Not measured yet")).toHaveLength(5);
    expect(screen.getByText(/The labels are AI-made/)).toBeTruthy();
  });

  it("tells an unscored published round from a scored one", () => {
    const { rerender } = render(<Evaluation quality={{ summary: null, results: null }} />);
    expect(screen.getByText(/has not been scored yet/)).toBeTruthy();
    expect(screen.getByText(/agreement overstates/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "evaluation/development/" });
    expect(link.getAttribute("href")).toMatch(/evaluation\/development$/);
    rerender(<Evaluation quality={{ summary, results: null }} />);
    expect(screen.getByText(/come from a fresh sample/)).toBeTruthy();
    expect(screen.queryByText(/has not been scored yet/)).toBeNull();
    const note = screen.getByRole("link", { name: "note on the labels" });
    expect(note.getAttribute("href")).toMatch(/evaluation\/labels\/README\.md$/);
  });

  it("marks precision and recall with their metrics", () => {
    const { container } = render(<Evaluation quality={{ summary, results: null }} />);
    const metric = (id: string) => container.querySelector(`[data-metric="${id}"]`);
    expect(metric("quality.precision")?.getAttribute("data-value")).toBe("0.5");
    expect(metric("quality.recall")?.textContent).toBe("25.0%");
    expect(screen.queryByRole("note", { name: "" })).toBeNull();
  });

  it("warns when the figures belong to another extractor", () => {
    const old = { ...summary, extractorVersion: EXTRACTOR_VERSION - 1 };
    render(<Evaluation quality={{ summary: old, results: null }} />);
    expect(screen.getByRole("note").textContent).toContain("older version");
  });
});
