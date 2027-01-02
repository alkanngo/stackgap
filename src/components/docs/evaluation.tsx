import { EXTRACTOR_VERSION } from "@/lib/extract";
import { formatPercent } from "@/lib/format";
import { Disclosure, DocSection, Entry, Ledger } from "./layout";
import type { Quality } from "./quality";
import { Metric } from "@/components/metric";
import { Fixed, formatDay } from "./values";

const DEVELOPMENT_URL = "https://github.com/alkanngo/stackgap/tree/main/evaluation/development";
const LABELS_URL = "https://github.com/alkanngo/stackgap/blob/main/evaluation/labels/README.md";

const percent = (share: number) => formatPercent((100 * share).toFixed(1));

function Range({ range }: { range: { low: number; high: number } | null }) {
  if (!range) return null;
  return (
    <span className="text-ink-3">
      {" "}
      (95% interval {percent(range.low)} to {percent(range.high)})
    </span>
  );
}

const NOT_MEASURED = (
  <span className="narrow text-sm font-medium text-ink-2">Not measured yet</span>
);

export function Evaluation({ quality }: { quality: Quality }) {
  const { summary, results } = quality;
  const stale = summary && summary.extractorVersion !== EXTRACTOR_VERSION;
  const fromSummary = "data/quality/extraction.json";
  const fromResults = "evaluation/results.json";
  return (
    <DocSection
      id="accuracy"
      title="Accuracy"
      wide={
        <div data-testid="evaluation">
          <Ledger>
            <Entry
              term="Precision"
              value={
                summary?.precision == null ? (
                  NOT_MEASURED
                ) : (
                  <Metric
                    id="quality.precision"
                    value={summary.precision}
                    format={(v) => percent(Number(v))}
                  />
                )
              }
            >
              Of the skills found, how many are right.
              <Fixed source={fromSummary}>
                <Range range={summary?.precisionInterval ?? null} />
              </Fixed>
            </Entry>
            <Entry
              term="Recall"
              value={
                summary?.recall == null ? (
                  NOT_MEASURED
                ) : (
                  <Metric
                    id="quality.recall"
                    value={summary.recall}
                    format={(v) => percent(Number(v))}
                  />
                )
              }
            >
              Of the skills asked for, how many are found.
              <Fixed source={fromSummary}>
                <Range range={summary?.recallInterval ?? null} />
              </Fixed>
            </Entry>
          </Ledger>
          <Disclosure fold summary="Requirement class, agreement between the agents and the sample">
            <Ledger>
              <Entry
                term="Requirement class"
                value={
                  results?.requirement.accuracy == null ? (
                    NOT_MEASURED
                  ) : (
                    <Fixed source={fromResults}>{percent(results.requirement.accuracy)}</Fixed>
                  )
                }
              >
                Must-have, nice to have or not marked: how often the class agrees with the
                reference.
                <Fixed source={fromResults}>
                  <Range range={results?.requirement.accuracyInterval ?? null} />
                </Fixed>
              </Entry>
              <Entry
                term="Agreement between the two agents"
                value={
                  results?.agreement.presence.f1 == null ? (
                    NOT_MEASURED
                  ) : (
                    <Fixed source={fromResults}>{percent(results.agreement.presence.f1)}</Fixed>
                  )
                }
              >
                F1 on which skills each ad asks for, before they were settled. Both labellers are
                instances of the same model, so their agreement overstates how reliable the labels
                are.
              </Entry>
              <Entry
                term="Ads in the sample"
                value={summary ? <Fixed source={fromSummary}>{summary.n}</Fixed> : NOT_MEASURED}
              >
                {summary && <>Scored on {formatDay(summary.date)}.</>}
              </Entry>
            </Ledger>
          </Disclosure>
        </div>
      }
      after={
        <>
          {stale && (
            <p role="note">
              These figures were measured with an older version of the extractor, not the one that
              read the ads now shown.
            </p>
          )}
          <p className="text-sm text-ink-3">
            The guidelines given to the agents are in <code>evaluation/LABELLING.md</code>, the
            labels and predictions in <code>evaluation/results.json</code>.
          </p>
        </>
      }
    >
      <p>
        A sample of real ads is labelled by two AI agents, separately and without seeing what the
        extractor found, and a third pass settles their disagreements.{" "}
        <strong>The labels are AI-made. No person has checked them.</strong>
      </p>
      <p>
        The sample was drawn on <time dateTime="2026-12-28">28 December 2026</time>, before the
        site&apos;s ads became worldwide: it holds Swedish and European ads. The figures may not
        hold for ads in other languages or from elsewhere. The extractor reads requirement words in
        English and Swedish only.
      </p>
      <p>
        Two earlier samples were development rounds: the extractor was tuned on them. Their ads and
        labels are kept in{" "}
        <a href={DEVELOPMENT_URL} rel="noopener" className="underline underline-offset-4">
          evaluation/development/
        </a>
        .{" "}
        {summary?.precision == null
          ? "The published round, a fresh sample that contains none of those ads, has not been scored yet, so no figure is given here."
          : "The figures here come from a fresh sample that contains none of those ads."}
      </p>
      {summary?.precision != null && (
        <p>
          In that sample one agent entered the labels of two ads under each other&apos;s id, which
          lowers the agreement figure (
          <a href={LABELS_URL} rel="noopener" className="underline underline-offset-4">
            note on the labels
          </a>
          ).
        </p>
      )}
    </DocSection>
  );
}
