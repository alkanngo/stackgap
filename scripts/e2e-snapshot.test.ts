import { describe, expect, it } from "vitest";
import {
  assertMayOverwrite,
  DEFAULT_E2E_URL,
  holdsContact,
  isEdge,
  readSnapshot,
} from "./e2e-snapshot";

describe("the recorded snapshot", () => {
  const { recordedAt, ads } = readSnapshot();

  it("loads, holds its ads and the made-up ones", () => {
    expect(recordedAt).toMatch(/^2026-12-30T/);
    expect(ads).toHaveLength(4170);
    expect(ads.filter((a) => isEdge(a[0]))).toHaveLength(5);
    for (const a of ads.filter((x) => isEdge(x[0]))) expect(a[4]).toMatch(/^Test case/);
    expect(
      ads.some((a) => a[4] === "Sigma Technology Software Solutions AB" && a[5] === "Lund"),
    ).toBe(true);
  });

  it("passes the contact scan", () => {
    const hits = ads.flatMap((a) =>
      [a[3], a[4], a[5], a[6], ...a[15].map((s) => s[2])]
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
