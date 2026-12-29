import { formatPercent } from "@/lib/format";

/**
 * The words for the two sides of the line on the job pages: an ad "you match", or one below the
 * "70% line".
 */
export function LineName({ lead = "below the" }: { lead?: string }) {
  return (
    <>
      {lead && `${lead} `}
      <span data-number-source="match rule">{formatPercent(70)}</span> line
    </>
  );
}
