"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { DeadEnd } from "./dead-end";

/** What a thrown error shows. The message stays in the logs; the reference finds it there. */
export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main>
      <DeadEnd
        title="Something went wrong"
        actions={
          <Button variant="solid" onClick={retry}>
            Try again
          </Button>
        }
      >
        <p role="alert">
          This page could not be shown. Your skills and saved jobs are not affected.
        </p>
        {digest && (
          <p className="text-sm">
            Reference: <code>{digest}</code>
          </p>
        )}
      </DeadEnd>
    </main>
  );
}
