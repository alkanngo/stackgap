import { formatCount } from "@/lib/format";
import { plural } from "@/lib/plural";

/** The head of the ads that name too few skills to lead: what they are and how many. */
export function ThinHeading({ count, source }: { count: number; source: string }) {
  return (
    <div
      data-thin-heading
      className="flex flex-wrap items-baseline gap-x-3 border-b border-ink pt-3 pb-1"
    >
      <h2 className="text-sm font-bold">Name only two or three skills</h2>
      <p className="text-sm text-ink-2">
        <span data-number-source={source}>{formatCount(count)}</span> {plural(count, "ad", "ads")}
      </p>
    </div>
  );
}
