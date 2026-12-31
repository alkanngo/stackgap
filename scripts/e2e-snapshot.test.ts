import { describe, expect, it } from "vitest";
import type { Workplace } from "../src/contract";
import { countRegions } from "../src/ingest/live-check";
import { computeLiveSet } from "../src/ingest/live-set";
import {
  assertMayOverwrite,
  DEFAULT_E2E_URL,
  holdsContact,
  isEdge,
  readSnapshot,
} from "./e2e-snapshot";

describe("the recorded snapshot", () => {
  const { recordedAt, ads } = readSnapshot();

  // The live set as the loader makes it: the window is measured back from the recorded run.
  const live = computeLiveSet(
    ads.map((a) => ({
      id: a[0],
      title: a[3],
      company: a[4],
      url: a[10],
      workplace: a[8] as Workplace,
      publishedAt: a[11] ? new Date(a[11]) : null,
      locations: a[16],
    })),
    new Date(recordedAt),
  );
  const row = (id: string) => live.rows.find((r) => r.adId === id);

  it("loads, holds its ads and the made-up ones", () => {
    expect(recordedAt).toMatch(/^2026-12-31T/);
    expect(ads).toHaveLength(7510);
    expect(ads.filter((a) => isEdge(a[0]))).toHaveLength(17);
    for (const a of ads.filter((x) => isEdge(x[0]))) {
      expect(a[4]).toMatch(/^Test case/);
      expect(a[10]).toMatch(/^https:\/\/example\.invalid\//);
    }
    expect(
      ads.some((a) => a[4] === "Sigma Technology Software Solutions AB" && a[5] === "Lund"),
    ).toBe(true);
  });

  it("makes a live set with every region in it", () => {
    expect(live.window.days).toBe(45);
    expect(live.rows).toHaveLength(6796);
    const counts = countRegions(live.rows);
    expect(counts).toEqual({
      "north-america": 2345,
      europe: 3524,
      sweden: 2478,
      "asia-pacific": 860,
      remote: 934,
      elsewhere: 247,
      unknown: 55,
      "europe-outside-sweden": 1046,
    });
    for (const region of ["north-america", "europe", "sweden", "asia-pacific", "remote"] as const) {
      expect(counts[region], region).toBeGreaterThan(500);
    }
    expect(counts["europe-outside-sweden"]).toBeGreaterThan(500);
  });

  it("has the made-up ads in the window, older than every real ad, and live", () => {
    const at = (made: boolean) =>
      ads.filter((a) => isEdge(a[0]) === made).map((a) => Date.parse(a[11]!));
    expect(Math.min(...at(true))).toBeGreaterThanOrEqual(Date.parse(live.window.since));
    expect(Math.max(...at(true))).toBeLessThan(Math.min(...at(false)));
    // Eight of the seventeen are copies: they are merged into edge-6.
    expect(
      live.rows
        .map((r) => r.adId)
        .filter(isEdge)
        .sort(),
    ).toEqual([
      "greenhouse:edge-6",
      "greenhouse:edge-7",
      "greenhouse:edge-8",
      "greenhouse:edge-9",
      ...[1, 2, 3, 4, 5].map((n) => `platsbanken:edge-${n}`),
    ]);
  });

  it("holds the shapes of places and language that the made-up ads stand for", () => {
    const nine = row("greenhouse:edge-6")!;
    expect(nine.copies).toBe(9);
    expect(nine.locations.map((l) => l.country)).toEqual(
      expect.arrayContaining(["SE", "NO", "DK", "DE", "GB", "US", "CA", "SG", "AU"]),
    );
    expect(new Set(nine.locations.map((l) => l.url)).size).toBe(9);
    expect(nine.regions).toEqual(["asia-pacific", "europe", "north-america", "sweden"]);
    expect(row("greenhouse:edge-7")).toMatchObject({ locations: [], regions: ["unknown"] });
    const japanese = ads.find((a) => a[0] === "greenhouse:edge-8")!;
    expect(japanese[9]).toBe("ja");
    expect(japanese[3]).toMatch(/\p{Script=Katakana}/u);
    expect(row("greenhouse:edge-9")).toMatchObject({
      workplace: "remote",
      regions: ["asia-pacific", "remote"],
      locations: [{ city: null, country: null, area: "asia-pacific" }],
    });
  });

  it("passes the contact scan", () => {
    const hits = ads.flatMap((a) =>
      [
        a[3],
        a[4],
        a[5],
        a[6],
        ...a[16].flatMap((p) => [p.city, p.region]),
        ...a[15].map((s) => s[2]),
      ]
        .filter((v): v is string => !!v && holdsContact(v))
        .map(() => a[0]),
    );
    expect(hits).toEqual([]);
    expect(ads.filter((a) => a[10].includes("@"))).toEqual([]);
  });

  it("is loaded only over a database that is the tests' own", () => {
    const other = "postgres://u:p@localhost:5432/stackgap";
    expect(() => assertMayOverwrite(DEFAULT_E2E_URL, {})).not.toThrow();
    expect(() => assertMayOverwrite(other, {})).toThrow(/_e2e/);
    expect(() => assertMayOverwrite(other, { E2E_DATABASE_URL: other })).not.toThrow();
  });
});
