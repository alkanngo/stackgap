import { RegionLink as Link } from "@/components/region-link";
import { buttonClass } from "@/components/button";
import { DeadEnd } from "@/components/docs/dead-end";

export default function JobNotFound() {
  return (
    <main>
      <DeadEnd
        title="No such job"
        actions={
          <Link href="/jobs" className={buttonClass("solid")}>
            See live ads
          </Link>
        }
      >
        <p>There is no ad at this address. It may be mistyped, or the ad was never read here.</p>
      </DeadEnd>
    </main>
  );
}
