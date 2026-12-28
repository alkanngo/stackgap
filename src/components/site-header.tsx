"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Field" },
  { href: "/jobs", label: "Jobs" },
  { href: "/trends", label: "Trends" },
] as const;

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="split items-stretch border-b border-hairline">
      <div className="short-side flex min-w-0 items-center justify-between gap-2">
        <Link
          href="/"
          className="wide -ml-1 flex min-h-14 items-center px-1 text-base font-extrabold sm:text-lg"
        >
          Stackgap
        </Link>
        <nav aria-label="Main">
          <ul className="flex sm:gap-2">
            {NAV.map(({ href, label }) => {
              const current = href === "/" ? path === "/" : path.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    className="flex min-h-14 min-w-11 items-center justify-center px-1.5 text-sm font-medium text-ink-2 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8 sm:px-3"
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div className="over-side flex items-center">
        <Link
          href="/methods"
          className="flex min-h-11 items-center text-sm text-ink-2 hover:text-ink"
        >
          Methods
        </Link>
      </div>
    </header>
  );
}
