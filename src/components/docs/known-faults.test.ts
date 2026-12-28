import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KNOWN_FAULTS } from "./known-faults";

describe("known faults", () => {
  it("have distinct ids", () => {
    expect(new Set(KNOWN_FAULTS.map((f) => f.id)).size).toBe(KNOWN_FAULTS.length);
  });

  it("are all repeated in the README", () => {
    const readme = readFileSync("README.md", "utf8").replace(/\s+/g, " ");
    const section = readme.slice(readme.indexOf("## Known faults"));
    for (const { title } of KNOWN_FAULTS) {
      expect(section).toContain(title);
    }
  });
});
