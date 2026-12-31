import { FULL_SKILLS } from "./rank";

/**
 * Which skills the product may advise: the one rule, for /, reports and the API. A skill, or two
 * together, is offered only if an ad it brings over the line names one of the visitor's skills:
 * without that someone who knows COBOL alone is sent to macOS.
 *
 * Advice counts, ranks and rings only the ads that name `FULL_SKILLS` skills or more (SPEC 11.4):
 * two or three skills say too little of a job to steer anyone by. Such an ad still crosses the
 * line and is a match; it is only no reason to learn anything.
 */
export interface Advice {
  /** Two skills together, not one. */
  pair: boolean;
  /** How many ads the stack matches now. */
  matches: number;
  /** How many skills the stack has; with none there is nothing to be related to. */
  owned: number;
  /** How many skills the ad names. */
  skillCount: number;
}

/** `have` is the half-weight of the ad that the stack holds. */
export function countsForAdvice(
  have: number,
  { pair, matches, owned, skillCount }: Advice,
): boolean {
  return skillCount >= FULL_SKILLS && (have > 0 || owned === 0 || (!pair && matches > 0));
}

/**
 * Said when no one or two skills reach a match from an ad that names one of the visitor's: ads
 * that name none of them may well be nearer, so it says which ads it speaks of. A report is read
 * by others, so it calls them "these skills" and asks nothing of its reader.
 */
export function noAdvice(names: readonly string[], on: "live" | "report" = "live"): string {
  const whose = names.length === 1 ? names[0] : `${on === "report" ? "these" : "your"} skills`;
  const none = `No ad with four skills or more that names ${whose} is within two skills of a match.`;
  return on === "report" ? none : `${none} Add the others you know.`;
}
