/** Scores for skill presence, requirement class and agreement between the two labellers. */
import { REQUIREMENTS, type Requirement } from "../src/contract";
import type { Labels } from "./labels";
import { PROVENANCE } from "./provenance";

/** Wilson score interval, 95 %. Null when there were no trials. */
export function wilson(successes: number, trials: number, z = 1.959964) {
  if (trials === 0) return null;
  const p = successes / trials;
  const denominator = 1 + (z * z) / trials;
  const centre = (p + (z * z) / (2 * trials)) / denominator;
  const half =
    (z / denominator) * Math.sqrt((p * (1 - p)) / trials + (z * z) / (4 * trials * trials));
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);

export interface Counts {
  tp: number;
  fp: number;
  fn: number;
}

/** A measure is null when its denominator is zero, never 0 or 1 by convention. */
export function prf({ tp, fp, fn }: Counts) {
  return {
    tp,
    fp,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  };
}

function count(gold: Iterable<string>, predicted: Iterable<string>): Counts {
  const g = new Set(gold);
  const p = new Set(predicted);
  const tp = [...p].filter((s) => g.has(s)).length;
  return { tp, fp: p.size - tp, fn: g.size - tp };
}

const add = (a: Counts, b: Counts): Counts => ({
  tp: a.tp + b.tp,
  fp: a.fp + b.fp,
  fn: a.fn + b.fn,
});
const none: Counts = { tp: 0, fp: 0, fn: 0 };

const mean = (values: (number | null)[]) => {
  const defined = values.filter((v): v is number => v !== null);
  return ratio(
    defined.reduce((sum, v) => sum + v, 0),
    defined.length,
  );
};

export function presence(gold: Map<string, Labels>, predicted: Map<string, Labels>) {
  const perAd = [...gold].map(([id, labels]) => ({
    id,
    ...prf(count(labels.keys(), predicted.get(id)?.keys() ?? [])),
  }));
  const micro = prf(perAd.reduce(add, none));
  const slugs = new Set(
    [...gold.values(), ...predicted.values()].flatMap((labels) => [...labels.keys()]),
  );
  const perSkill = [...slugs].sort().map((slug) => {
    const counts = [...gold].reduce((sum, [id, labels]) => {
      const inGold = labels.has(slug);
      const found = predicted.get(id)?.has(slug) ?? false;
      return add(sum, {
        tp: inGold && found ? 1 : 0,
        fp: !inGold && found ? 1 : 0,
        fn: inGold && !found ? 1 : 0,
      });
    }, none);
    return {
      slug,
      ...prf(counts),
      precisionInterval: wilson(counts.tp, counts.tp + counts.fp),
      recallInterval: wilson(counts.tp, counts.tp + counts.fn),
    };
  });
  return {
    micro: {
      ...micro,
      precisionInterval: wilson(micro.tp, micro.tp + micro.fp),
      recallInterval: wilson(micro.tp, micro.tp + micro.fn),
    },
    // Unweighted mean over the ads where each measure is defined.
    macro: {
      precision: mean(perAd.map((a) => a.precision)),
      recall: mean(perAd.map((a) => a.recall)),
      f1: mean(perAd.map((a) => a.f1)),
    },
    perSkill,
  };
}

/** Pairs of classes for the skills both sides marked. */
function sharedClasses(a: Map<string, Labels>, b: Map<string, Labels>) {
  return [...a].flatMap(([id, left]) =>
    [...left].flatMap(([slug, x]) => {
      const y = b.get(id)?.get(slug);
      return y ? [[x, y] as const] : [];
    }),
  );
}

/** Requirement class on the skills present in both; rows are the reference, columns predictions. */
export function requirementScores(gold: Map<string, Labels>, predicted: Map<string, Labels>) {
  const pairs = sharedClasses(gold, predicted);
  const row = () =>
    Object.fromEntries(REQUIREMENTS.map((r) => [r, 0])) as Record<Requirement, number>;
  const confusion = { required: row(), preferred: row(), unknown: row() };
  for (const [x, y] of pairs) confusion[x][y] += 1;
  const correct = pairs.filter(([x, y]) => x === y).length;
  return {
    n: pairs.length,
    correct,
    accuracy: ratio(correct, pairs.length),
    accuracyInterval: wilson(correct, pairs.length),
    confusion,
  };
}

/** Cohen's kappa for two raters over the same items; null when chance agreement is total. */
export function cohenKappa(pairs: readonly (readonly [string, string])[]): number | null {
  const n = pairs.length;
  if (n === 0) return null;
  const observed = pairs.filter(([x, y]) => x === y).length / n;
  const classes = new Set(pairs.flat());
  let expected = 0;
  for (const c of classes) {
    expected +=
      (pairs.filter(([x]) => x === c).length / n) * (pairs.filter(([, y]) => y === c).length / n);
  }
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}

/** `universe` is every slug that could have been marked on every ad. */
export function agreement(
  a: Map<string, Labels>,
  b: Map<string, Labels>,
  universe: readonly string[],
) {
  const marked = [...a].flatMap(([id, left]) =>
    universe.map(
      (slug) => [String(left.has(slug)), String(b.get(id)?.has(slug) ?? false)] as const,
    ),
  );
  const classes = sharedClasses(a, b);
  return {
    presence: { f1: presence(a, b).micro.f1, kappa: cohenKappa(marked), items: marked.length },
    requirement: {
      n: classes.length,
      agreement: ratio(classes.filter(([x, y]) => x === y).length, classes.length),
      kappa: cohenKappa(classes),
    },
  };
}

export function qualitySummary(results: {
  generatedAt: string;
  extractorVersion: number;
  sampleSize: number;
  presence: ReturnType<typeof presence>;
}) {
  const { micro } = results.presence;
  return {
    precision: micro.precision,
    recall: micro.recall,
    n: results.sampleSize,
    precisionInterval: micro.precisionInterval,
    recallInterval: micro.recallInterval,
    extractorVersion: results.extractorVersion,
    date: results.generatedAt.slice(0, 10),
    ...PROVENANCE,
  };
}
