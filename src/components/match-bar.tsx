// not from the contract itself, whose validator would then reach the browser
import { isOver, isScored } from "@/lib/match/score";

/**
 * How far one ad's match reaches, measured against the line. The bar is a split
 * grid itself, so its tick sits at 70% of whatever width it is given; placed
 * across a full-width row it lands on the page rule.
 */
export function MatchBar({
  have,
  total,
  skillCount,
  className = "",
}: {
  have: number;
  total: number;
  skillCount: number;
  className?: string;
}) {
  const scored = isScored(skillCount);
  const over = scored && isOver(have, total);
  const percent = scored ? Math.floor((100 * have) / total) : 0;
  const text = !scored
    ? "No score: fewer than 2 skills"
    : `${percent}% match, ${over ? "over" : "short of"} the 70% line`;
  return (
    <div className={className}>
      <div role="img" aria-label={text} className="relative h-4">
        <div className="absolute inset-x-0 top-1.5 h-1 bg-hairline" />
        {scored && (
          <div
            className={`absolute top-1 left-0 h-2 ${over ? "bg-over" : "bg-ink-3"}`}
            style={{ width: `${percent}%` }}
          />
        )}
        <div className="absolute inset-y-0 left-[70%] w-[1.5px] -translate-x-1/2 bg-ink" />
      </div>
      <p
        aria-hidden="true"
        className={`text-xs ${over ? "font-semibold text-over" : "text-ink-3"}`}
      >
        {text}
      </p>
    </div>
  );
}
