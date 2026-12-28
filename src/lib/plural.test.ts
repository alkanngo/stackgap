import { expect, test } from "vitest";
import { plural } from "./plural";

test("only one is singular", () => {
  expect([0, 1, 2].map((n) => plural(n, "ad", "ads"))).toEqual(["ads", "ad", "ads"]);
});
