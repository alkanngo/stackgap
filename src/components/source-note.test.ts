import { expect, test } from "vitest";
import { sourceNote } from "./source-note";

test("Sweden's job site is named only where some ad counted comes from it", () => {
  expect(sourceNote(true)).toBe(
    "Ads from company boards we chose and Sweden’s public job site, not every ad there is.",
  );
  expect(sourceNote(false)).toBe("Ads from company boards we chose, not every ad there is.");
});
