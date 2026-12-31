/** The report in a sentence or two, shared by the page's title, its social card and image. */
import { bestStep } from "@/field/offer";
import type { Region, ReportBlock } from "@/contract";
import { formatCount } from "@/lib/format";
import { REGION_NAMES } from "@/lib/regions";
import type { Report } from "@/server/reports";

export const longDate = (instant: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(instant));

const SHOWN_SKILLS = 4;

/**
 * How a sentence about ads names the region: "remote ads", "ads in Europe". Worldwide is every ad
 * and adds no word.
 */
export function regionWords(region: Region): { before: string; after: string } {
  if (region === "remote") return { before: "remote ", after: "" };
  return { before: "", after: region === "worldwide" ? "" : ` in ${REGION_NAMES[region]}` };
}

/**
 * A report's address showing `region`. Without `?region=` it opens the region it was made for, so
 * Worldwide is written out only for a report made for another.
 */
export function reportHref(id: string, region: Region, madeFor: Region): string {
  return region === "worldwide" && madeFor === "worldwide"
    ? `/r/${id}`
    : `/r/${id}?region=${region}`;
}

export function skillList(skills: ReportBlock["skills"]): string {
  const names = skills.slice(0, SHOWN_SKILLS).map((s) => s.name);
  const more = skills.length - names.length;
  return names.join(", ") + (more > 0 ? ` and ${more} more` : "");
}

export function headline({ counts, skills }: ReportBlock, region: Region): string {
  const { before, after } = regionWords(region);
  const ads = counts.over === 1 ? "ad matches" : "ads match";
  return `${formatCount(counts.over)} ${before}${ads} ${skillList(skills)}${after}`;
}

/** The same step as the report rings: a skill, or two that only count together. */
export function gain({ payload, named }: Pick<Report, "payload" | "named">): string {
  const { nextBest } = payload;
  const best = bestStep([
    ...(named?.next ?? (nextBest?.basis === "line" ? [nextBest] : [])).map((skill) => ({
      name: skill.name,
      count: skill.adsMoved,
    })),
    ...(named?.pairs ?? []).map((pair) => ({
      name: `${pair.first.name} and ${pair.second.name}`,
      count: pair.adsMoved,
    })),
  ]);
  return best ? `${best.name} would add ${formatCount(best.count)}.` : "";
}
