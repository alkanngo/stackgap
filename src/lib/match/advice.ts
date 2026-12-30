/**
 * Which skills the product may advise: the one rule, for /, reports and the API. A skill, or two
 * together, is offered only if an ad it brings over the line names one of the visitor's skills:
 * without that someone who knows COBOL alone is sent to macOS. The rule decides only what is
 * offered; the number beside an offer is every ad that crosses the line.
 */
export interface Advice {
  /** Two skills together, not one. */
  pair: boolean;
  /** How many ads the stack matches now. */
  matches: number;
  /** How many skills the stack has; with none there is nothing to be related to. */
  owned: number;
}

/** `have` is the half-weight of the ad that the stack holds. */
export function countsForAdvice(have: number, { pair, matches, owned }: Advice): boolean {
  return have > 0 || owned === 0 || (!pair && matches > 0);
}

/**
 * Said when no one or two skills reach a match from an ad that names one of the visitor's: ads
 * that name none of them may well be nearer, so it says which ads it speaks of. A report is read
 * by others, so it calls them "these skills" and asks nothing of its reader.
 */
export function noAdvice(names: readonly string[], on: "live" | "report" = "live"): string {
  const whose = names.length === 1 ? names[0] : `${on === "report" ? "these" : "your"} skills`;
  const none = `No ad that names ${whose} is within two skills of a match.`;
  return on === "report" ? none : `${none} Add the others you know.`;
}
