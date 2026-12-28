import { describe, expect, it } from "vitest";
import { SOURCES } from "@/contract";
import { SOURCE_ORDER } from "./sources";

describe("source order", () => {
  it("is the contract's, which the payload's numbers point into", () => {
    expect(SOURCE_ORDER).toEqual(SOURCES);
  });
});
