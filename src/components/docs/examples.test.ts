import { parse, specifiedRules, validate } from "graphql";
import { describe, expect, it } from "vitest";
import { limitsRule } from "@/graphql/limits";
import { schema } from "@/graphql/schema";
import { EXAMPLES } from "./examples";

describe("example queries", () => {
  it.each(EXAMPLES)("$label is valid and within the limits", ({ query }) => {
    expect(validate(schema, parse(query), [...specifiedRules, limitsRule])).toEqual([]);
  });

  it("have distinct ids", () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
  });
});
