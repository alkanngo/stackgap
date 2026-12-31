import { expect, test } from "vitest";
import { openingLabels, type JobRow } from "./model";

const ad = (id: string, publishedAt: string): JobRow => ({
  id,
  source: "greenhouse",
  title: "Engineering Manager",
  company: "Okta",
  locations: [],
  language: "en",
  workplace: "onsite" as JobRow["workplace"],
  url: "https://example.com",
  publishedAt,
  closedAt: null,
  skills: [],
});

test("two openings that read the same are told apart by the source's ad number", () => {
  const labels = openingLabels([
    ad("greenhouse:8378013", "2026-11-17T08:00:00Z"),
    ad("greenhouse:8378014", "2026-11-17T09:00:00Z"),
    ad("greenhouse:8378015", "2026-11-18T09:00:00Z"),
  ]).map((l) => l.words);
  expect(labels).toEqual([
    "Greenhouse, 17 Nov 2026, ad 8378013",
    "Greenhouse, 17 Nov 2026, ad 8378014",
    "Greenhouse, 18 Nov 2026",
  ]);
});
