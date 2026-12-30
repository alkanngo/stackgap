/**
 * Which ads may count when the product advises a skill to learn: the one rule, for /, reports and
 * the API. Two skills together count only ads that already name one of the visitor's, and so does
 * a single skill while nothing matches: without it someone who knows COBOL alone is sent to macOS.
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

/** Said when no one or two skills reach a match from an ad that names one of the visitor's. */
export const NO_ADVICE = "No one or two skills bring you a match yet: add the others you know.";
