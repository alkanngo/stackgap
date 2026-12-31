/**
 * The layout of the 404 and error pages: what happened short of the line, the ways on past it,
 * and one figure that stops before reaching it.
 */
import { RegionLink as Link } from "@/components/region-link";
import { PAGE_TITLE } from "@/components/page-header";

const WAYS = [
  { href: "/", label: "The field" },
  { href: "/jobs", label: "Jobs" },
  { href: "/trends", label: "Trends" },
  { href: "/data", label: "Data" },
  { href: "/methods", label: "Methods" },
] as const;

export function DeadEnd({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="split min-h-[60dvh]">
      <div className="short-side py-8 md:py-12">
        <h1 className={PAGE_TITLE}>{title}</h1>
        <div aria-hidden="true" className="mt-8 flex items-center">
          <div className="h-1.5 w-3/5 bg-dot-short" />
          <div className="ml-2 size-4 shrink-0 rounded-full border-2 border-dot-short" />
        </div>
        <div className="mt-8 max-w-prose space-y-3 text-base text-ink-2 md:text-lg">{children}</div>
        {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
      </div>
      <nav aria-label="Other pages" className="over-side py-8 md:py-12">
        <ul>
          {WAYS.map((way) => (
            <li key={way.href}>
              <Link
                href={way.href}
                className="flex min-h-11 items-center text-sm font-medium underline decoration-hairline underline-offset-4 hover:decoration-ink md:text-lg"
              >
                {way.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
