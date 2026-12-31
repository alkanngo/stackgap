import type { Metadata } from "next";
import { RegionLink as Link } from "@/components/region-link";
import { buttonClass } from "@/components/button";
import { DeadEnd } from "@/components/docs/dead-end";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main>
      <DeadEnd
        title="Page not found"
        actions={
          <Link href="/" className={buttonClass("solid")}>
            Go to the start page
          </Link>
        }
      >
        <p>There is nothing at this address. The link may be mistyped, or the page has moved.</p>
      </DeadEnd>
    </main>
  );
}
