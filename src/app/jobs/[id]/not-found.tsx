import Link from "next/link";
import { buttonClass } from "@/components/button";

export default function JobNotFound() {
  return (
    <main className="split">
      <div className="short-side py-12">
        <h1 className="wide text-xl font-bold">No such job</h1>
        <p className="mt-2 max-w-prose text-ink-2">
          There is no ad at this address. It may be mistyped, or the ad was never read here.
        </p>
        <Link href="/jobs" className={`${buttonClass()} mt-5`}>
          See live ads
        </Link>
      </div>
    </main>
  );
}
