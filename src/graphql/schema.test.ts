import { readFileSync } from "node:fs";
import { buildSchema, lexicographicSortSchema, printSchema } from "graphql";
import { expect, test } from "vitest";
import { schema } from "./schema";

test("the Pothos schema matches the contract exactly", () => {
  const contract = buildSchema(readFileSync("src/contract/schema.graphql", "utf8"));
  const print = (s: typeof contract) => printSchema(lexicographicSortSchema(s));
  expect(print(schema)).toBe(print(contract));
});
