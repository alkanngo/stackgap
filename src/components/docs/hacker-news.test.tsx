// The values here are made up, for tests only.
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { HackerNews } from "./hacker-news";

const values: Record<string, number> = {
  "trend.hn.posts": 1234,
  "trend.hn.threads": 12,
  "quality.hn.precision": 0.9,
  "quality.hn.recall": 0.8,
  "quality.hn.class": 0.7,
  "quality.hn.agreement": 0.95,
  "quality.hn.sample": 40,
  "quality.hn.other": 3,
};
vi.mock("@/lib/metrics/run", () => ({ runMetric: async (id: string) => values[id] ?? null }));

test("states the lean, the AI labels and the figures, each as a metric", async () => {
  const { container } = render(await HackerNews());
  expect(screen.getByRole("heading", { name: "Hacker News history" })).toBeDefined();
  expect(container.textContent).toContain("is not a sample of the job market");
  expect(container.textContent).toContain("AI-labelled");
  const shown = (id: string) => container.querySelector(`[data-metric="${id}"]`)?.textContent;
  expect(shown("quality.hn.precision")).toBe("90.0%");
  expect(shown("quality.hn.recall")).toBe("80.0%");
  expect(shown("quality.hn.other")).toBe("3");
  expect(shown("trend.hn.posts")).toBe("1,234");
});
