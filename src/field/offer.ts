/**
 * The one step that is ringed and named, on / and in a report: of the skills and pairs on offer,
 * the one that brings most ads over the line; equal ones keep their order, singles first.
 */
export function bestStep<T extends { count: number }>(steps: readonly T[]): T | undefined {
  return steps.reduce<T | undefined>(
    (best, step) => (step.count > (best?.count ?? 0) ? step : best),
    undefined,
  );
}
