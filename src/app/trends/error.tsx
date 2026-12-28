"use client";

import { Button } from "@/components/button";
import { ErrorState } from "@/components/states";

export default function TrendsError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main data-own-line>
      <h1 className="sr-only">Trends</h1>
      <ErrorState title="Trends did not load" action={<Button onClick={retry}>Try again</Button>}>
        The monthly history could not be read just now.
      </ErrorState>
    </main>
  );
}
