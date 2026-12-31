import type { Source } from "@/contract";

/**
 * The contract's `SOURCES`, in its order: the payload names a source by its place in it. Written
 * here again because importing the value would bring the contract's validator to the browser.
 */
export const SOURCE_ORDER = [
  "platsbanken",
  "greenhouse",
  "ashby",
  "lever",
] as const satisfies readonly Source[];
