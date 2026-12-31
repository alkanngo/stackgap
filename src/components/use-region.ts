"use client";

/**
 * The region lives in the address. Choosing one adds a history entry and keeps every other
 * parameter; Next's `useSearchParams` follows it without a request to the server.
 */
import { useSearchParams } from "next/navigation";
import { useCallback } from "react";
import type { Region } from "@/contract";
import { parseRegion } from "@/lib/regions";
import { withRegion } from "./region-href";

export function useRegion(): [Region, (next: Region) => void] {
  const region = parseRegion(useSearchParams().get("region"));
  const choose = useCallback((next: Region) => {
    const { pathname, search, hash } = window.location;
    window.history.pushState(null, "", withRegion(pathname + search, next) + hash);
  }, []);
  return [region, choose];
}
