import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { formatPercent } from "@/lib/format";
import { TAXONOMY } from "@/lib/skills/taxonomy";
import { RESULTS_FILE } from "./quality";

const readme = readFileSync("README.md", "utf8").replace(/\s+/g, " ");
const results = JSON.parse(readFileSync(RESULTS_FILE, "utf8"));
const percent = (share: number) => formatPercent((100 * share).toFixed(1));

/** The second cell of the accuracy table row whose label starts with `label`. */
function figure(label: string): string | undefined {
  return readme.split(`| ${label}`)[1]?.split("|")[1]?.trim();
}

describe("README", () => {
  it("gives the accuracy figures of the scored sample", () => {
    expect(figure("Precision")).toBe(percent(results.precision));
    expect(figure("Recall")).toBe(percent(results.recall));
    expect(figure("Requirement class")).toBe(percent(results.requirement.accuracy));
    expect(figure("Agreement")).toBe(percent(results.agreement.presence.f1));
    expect(readme).toContain(`sample of ${results.sampleSize} real ads`);
  });

  it("names the extractor version of the code, which is the one scored", () => {
    expect(results.extractorVersion).toBe(EXTRACTOR_VERSION);
    const named = [...readme.matchAll(/extractor version (\d+)/gi)].map((m) => Number(m[1]));
    expect(named).toEqual([EXTRACTOR_VERSION, EXTRACTOR_VERSION]);
  });

  it("counts the technologies in the taxonomy", () => {
    expect(readme).toContain(`a list of ${TAXONOMY.length} technologies`);
  });
});
