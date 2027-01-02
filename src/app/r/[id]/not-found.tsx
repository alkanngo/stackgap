import { RegionLink as Link } from "@/components/region-link";
import { buttonClass } from "@/components/button";
import { EmptyState } from "@/components/states";

export default function ReportNotFound() {
  return (
    <main>
      <h1 className="sr-only">Report not found</h1>
      <EmptyState
        title="There is no report at this address"
        action={
          <Link href="/" className={buttonClass("outline")}>
            See which tech jobs your CV matches
          </Link>
        }
      >
        The link may have been cut short when it was copied.
      </EmptyState>
    </main>
  );
}
