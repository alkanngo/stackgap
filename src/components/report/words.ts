import { bestStep } from "@/field/offer";
import type { Report } from "@/server/reports";
/** The report in a sentence or two, shared by the page's title, its social card and image. */
import type { ReportPayload } from "@/contract";
import { formatCount } from "@/lib/format";

export const longDate = (instant: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(instant));

const SHOWN_SKILLS = 4;

export function skillList(skills: ReportPayload["skills"]): string {
  const names = skills.slice(0, SHOWN_SKILLS).map((s) => s.name);
  const more = skills.length - names.length;
  return names.join(", ") + (more > 0 ? ` and ${more} more` : "");
}

export function headline({ counts, skills }: ReportPayload): string {
  const ads = counts.over === 1 ? "ad matches" : "ads match";
  return `${formatCount(counts.over)} ${ads} ${skillList(skills)}`;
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
