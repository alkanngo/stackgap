/** The short form of the results that the app reads (data/quality/hn-extraction.json). */
import type { agreement, presence, requirementScores } from "../metrics";

export function summaryOf(results: {
  generatedAt: string;
  extractorVersion: number;
  sampleSize: number;
  notAds: readonly string[];
  presence: ReturnType<typeof presence>;
  requirement: ReturnType<typeof requirementScores>;
  agreement: ReturnType<typeof agreement>;
}) {
  const { micro } = results.presence;
  return {
    precision: micro.precision,
    recall: micro.recall,
    n: results.sampleSize,
    precisionInterval: micro.precisionInterval,
    recallInterval: micro.recallInterval,
    classAccuracy: results.requirement.accuracy,
    agreement: results.agreement.presence.f1,
    notAds: results.notAds.length,
    extractorVersion: results.extractorVersion,
    date: results.generatedAt.slice(0, 10),
    labelledBy: "AI",
    labellers: "two instances of the same AI model, working blind, and an adjudicator",
    caveats: [
      "AI-labelled: no person has checked the labels.",
      "Both labellers are instances of the same AI model, so their agreement overstates how reliable the labels are.",
      "A small sample: 40 posts.",
    ],
  };
}
