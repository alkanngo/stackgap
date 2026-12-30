import { formatCount } from "@/lib/format";
import { plural } from "@/lib/plural";

/**
 * The head of the ads that name too few skills to lead, as strong as the head of those above: it
 * says why a full match stands below a lower one.
 */
export function ThinHeading({
  count,
  source,
  of,
}: {
  count: number;
  source: string;
  /** The head above that these are a part of: how many it counts, and that number traced. */
  of?: { total: number; figure: React.ReactNode };
}) {
  return (
    <div
      data-thin-heading
      className="flex flex-wrap items-baseline gap-x-3 border-b border-ink pt-3 pb-1"
    >
      <h2 className="text-base font-bold">Too few skills to judge</h2>
      <p className="text-sm text-ink-2">
        <span data-number-source={source}>{formatCount(count)}</span>{" "}
        {of ? (
          <>
            of the {of.figure} {plural(of.total, "ad", "ads")}
          </>
        ) : (
          plural(count, "ad", "ads")
        )}
      </p>
      <p className="text-sm text-ink-2">
        They name only two or three skills, so they rank after the rest.
      </p>
    </div>
  );
}
