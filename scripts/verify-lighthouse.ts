/** Lighthouse mobile preset on every page of a running production build; medians of 3 runs. */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import { belowThreshold, medianRun, table, type Run } from "./verify-lighthouse-core";
import { BASE_URL, pagePaths } from "./verify-pages";

const RUNS = 3;
const LOCAL_CHROME = "/opt/pw-browsers/chromium";

const browser = await chromium.launch();
const pages = await pagePaths(browser).finally(() => browser.close());

const chromePath =
  process.env.CHROME_PATH ?? (existsSync(LOCAL_CHROME) ? LOCAL_CHROME : undefined);
const chrome = await launch({ chromePath, chromeFlags: ["--headless=new", "--no-sandbox"] });
const rows: { name: string; run: Run }[] = [];
const failures: string[] = [];
try {
  for (const { name, path } of pages) {
    const runs: Run[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      // No config: Lighthouse's default is the mobile preset with simulated throttling.
      const result = await lighthouse(`${BASE_URL}${path}`, {
        port: chrome.port,
        output: "json",
        logLevel: "error",
      });
      const lhr = result?.lhr;
      if (!lhr || lhr.runtimeError) {
        throw new Error(`${name}: ${lhr?.runtimeError?.message ?? "no result"}`);
      }
      const score = (id: string) => Math.round((lhr.categories[id]?.score ?? 0) * 100);
      const value = (id: string) => {
        const numeric = lhr.audits[id]?.numericValue;
        if (numeric === undefined) throw new Error(`${name}: ${id} was not measured`);
        return numeric;
      };
      runs.push({
        performance: score("performance"),
        accessibility: score("accessibility"),
        bestPractices: score("best-practices"),
        seo: score("seo"),
        lcp: value("largest-contentful-paint"),
        tbt: value("total-blocking-time"),
        cls: value("cumulative-layout-shift"),
      });
    }
    const run = medianRun(runs);
    rows.push({ name, run });
    failures.push(...belowThreshold(run).map((why) => `${name}: ${why}`));
    console.log(`${name}: ${RUNS} runs done`);
  }
} finally {
  await chrome.kill();
}

const report = table(rows);
console.log(report);
mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/lighthouse.txt", `${report}\n`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log("verify:lighthouse: ok");
