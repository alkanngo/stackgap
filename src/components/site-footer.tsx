import { RegionLink as Link } from "@/components/region-link";

export function SiteFooter() {
  return (
    <footer className="mt-8 flex flex-col gap-x-8 border-t border-hairline py-2 text-sm text-ink-3 md:flex-row md:items-center md:justify-between">
      <p>
        Job ads from Platsbanken (Arbetsförmedlingen) and from Greenhouse, Ashby and Lever job
        boards. Ad text is read and thrown away; no contact details are kept.{" "}
        <Link href="/data#removal" className="underline underline-offset-4 hover:text-ink">
          Employers can have their ads removed
        </Link>
        .
      </p>
      <nav aria-label="About the data" className="flex shrink-0 gap-6">
        <Link href="/methods" className="flex min-h-11 items-center hover:text-ink">
          Methods
        </Link>
        <Link href="/data" className="flex min-h-11 items-center hover:text-ink">
          Data and API
        </Link>
      </nav>
    </footer>
  );
}
