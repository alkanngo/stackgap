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

/** `href` with the region of the address as it is now: for moves made by code, not by a link. */
export function keepRegion(href: string): string {
  return withRegion(href, parseRegion(new URLSearchParams(window.location.search).get("region")));
}

export function useRegion(): [Region, (next: Region) => void] {
  // no query outside the app's router (a component rendered on its own): Worldwide then
  const region = parseRegion(useSearchParams()?.get("region") ?? null);
  const choose = useCallback((next: Region) => {
    const { pathname, search, hash } = window.location;
    window.history.pushState(null, "", withRegion(pathname + search, next) + hash);
  }, []);
  return [region, choose];
}
