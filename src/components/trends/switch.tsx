import { RegionLink as Link } from "@/components/region-link";
import { CHOICE } from "./choice";

/** The two views of /trends. They are two sources, never shown together. */
export function SourceSwitch({
  current,
  skills,
}: {
  current: "hn" | "sweden";
  /** The address's own `skills`, which the other view keeps; null when it names none. */
  skills: string | null;
}) {
  const query = (data: "hn" | "sweden") => {
    const parts = [
      ...(data === "sweden" ? ["data=sweden"] : []),
      ...(skills === null ? [] : [`skills=${skills}`]),
    ];
    return parts.length ? `/trends?${parts.join("&")}` : "/trends";
  };
  return (
    <nav aria-label="Data source" className="flex gap-1 pt-4">
      {(
        [
          ["hn", "Hacker News"],
          ["sweden", "Sweden"],
        ] as const
      ).map(([data, label]) => (
        <Link
          key={data}
          href={query(data)}
          aria-current={current === data ? "page" : undefined}
          className={`${CHOICE} inline-flex items-center`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
