// Screenshots for README.md, from a running production build with real ads:
//   npm run build && npm start, then: node docs/screenshots/capture.mjs
// BASE_URL points elsewhere if needed. Pages that do not answer 200 are skipped.
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = fileURLToPath(new URL(".", import.meta.url));
const pages = { field: "/", jobs: "/jobs", trends: "/trends", data: "/data", methods: "/methods" };
const views = [
  { suffix: "1440", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { suffix: "390-dark", viewport: { width: 390, height: 844 }, colorScheme: "dark" },
];

const browser = await chromium.launch();
for (const { suffix, ...options } of views) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  for (const [name, path] of Object.entries(pages)) {
    const response = await page.goto(new URL(path, base).href, { waitUntil: "load" });
    if (!response?.ok()) {
      console.log(`skipped ${path}: HTTP ${response?.status()}`);
      continue;
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${out}${name}-${suffix}.png` });
    console.log(`${name}-${suffix}.png`);
  }
  await context.close();
}
await browser.close();
