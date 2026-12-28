/**
 * Import `test` and `expect` from here. Each test gets its own client address (the server under
 * test runs with TRUST_PROXY), so one test cannot use up another's rate limit.
 */
import { createHash } from "node:crypto";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide, testInfo) => {
    const [a, b, c] = createHash("sha256")
      .update(`${testInfo.project.name} ${testInfo.testId} ${testInfo.repeatEachIndex}`)
      .digest();
    // 10.0.0.0/8 is private: these addresses belong to nobody.
    await provide({ ...extraHTTPHeaders, "x-forwarded-for": `10.${a}.${b}.${c}` });
  },
});
