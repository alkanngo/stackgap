/** axe on every page of a running production build at both sizes: no serious or critical issue. */
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { BASE_URL, pagePaths } from "./verify-pages";

const browser = await chromium.launch();
let failures = 0;
try {
  const pages = await pagePaths(browser);
  for (const width of [390, 1440]) {
    for (const colorScheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme });
      const page = await context.newPage();
      for (const { name, path } of pages) {
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
        // The cast bridges two copies of playwright-core's types (axe resolves a newer one).
        const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
        const { violations } = await new AxeBuilder(options).analyze();
        const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        failures += bad.length;
        console.log(`${name.padEnd(14)} ${width} ${colorScheme.padEnd(5)} serious=${bad.length}`);
        for (const v of bad) console.error(`FAIL ${name}: ${v.id} x${v.nodes.length}: ${v.help}`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (failures > 0) process.exit(1);
console.log("verify:axe: ok");
