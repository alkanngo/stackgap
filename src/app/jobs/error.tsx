"use client";

import { Button } from "@/components/button";
import { ErrorState } from "@/components/states";

export default function JobsError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main>
      <h1 className="sr-only">Jobs</h1>
      <ErrorState title="Jobs did not load" action={<Button onClick={retry}>Try again</Button>}>
        The ads could not be read just now.
      </ErrorState>
    </main>
  );
}
