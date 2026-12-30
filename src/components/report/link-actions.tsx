"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/button";

const nothing = () => () => {};

/** Copy the report's address, or hand it to the system's share sheet where there is one. */
export function LinkActions({
  path,
  children,
}: {
  path: string;
  /** What else one can do with the report, beside the link. */
  children?: React.ReactNode;
}) {
  const url = useSyncExternalStore(
    nothing,
    () => new URL(path, window.location.origin).href,
    () => path,
  );
  const canShare = useSyncExternalStore(
    nothing,
    () => typeof navigator.share === "function",
    () => false,
  );
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      // no clipboard here (blocked, or not a secure page): show the address to copy by hand
      setState("manual");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="solid" onClick={copy}>
        Copy link
      </Button>
      {canShare && (
        <Button onClick={() => void navigator.share({ url }).catch(() => {})}>Share</Button>
      )}
      {children}
      <p role="status" className="text-sm text-ink-2">
        {state === "copied" ? "Link copied." : state === "manual" ? "Copy the address below." : ""}
      </p>
      {state === "manual" && (
        <input
          readOnly
          autoFocus
          aria-label="Address of this report"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-h-11 w-full rounded-control border border-edge bg-raised px-3 text-sm"
        />
      )}
    </div>
  );
}
