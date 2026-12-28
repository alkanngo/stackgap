import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="split mt-16 border-t border-hairline text-sm text-ink-3">
      <div className="short-side py-6">
        <p className="max-w-prose">
          Job ads from Platsbanken (Arbetsförmedlingen), Greenhouse and Ashby job boards. Ad text is
          read and thrown away; no contact details are kept.
        </p>
      </div>
      <nav aria-label="About the data" className="over-side flex flex-col py-4">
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
