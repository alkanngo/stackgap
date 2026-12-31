"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RegionLink } from "@/components/region-link";

const NAV = [
  { href: "/", label: "Field" },
  { href: "/jobs", label: "Jobs" },
  { href: "/trends", label: "Trends" },
  { href: "/data", label: "Data" },
  { href: "/methods", label: "Methods" },
] as const;

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 border-b border-hairline max-sm:gap-x-2">
      <RegionLink
        href="/"
        className="wide -ml-1 flex min-h-14 items-center px-1 text-base font-extrabold max-[359px]:min-h-11 sm:text-lg"
      >
        Stackgap
      </RegionLink>
      <nav aria-label="Main" className="max-[359px]:w-full">
        <ul className="-mr-1.5 flex max-[359px]:-mx-1 max-[359px]:justify-between sm:gap-2">
          {NAV.map(({ href, label }) => {
            // a report is a page of its own: nothing is current there
            const current = href === "/" ? path === "/" : path.startsWith(href);
            // the Field and the jobs are of a region; the other pages are of everything
            const To = href === "/" || href === "/jobs" ? RegionLink : Link;
            return (
              <li key={href}>
                <To
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className="flex min-h-14 min-w-11 items-center justify-center px-1.5 text-sm font-medium max-sm:px-1 max-[359px]:min-h-11 max-[359px]:px-1 text-ink-2 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8 sm:px-3"
                >
                  {label}
                </To>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
