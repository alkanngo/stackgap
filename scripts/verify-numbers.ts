/**
 * Loads every page of a running production build and checks each rendered number:
 * - `[data-metric]` elements must equal their query in src/lib/metrics/registry.ts, with the
 *   parameters in `data-metric-params` (JSON), run here through this script's own connection;
 * - other digits in <main> must sit in an element that names its source, or match the
 *   allow-list in verify-numbers-core.ts.
 */
import { readFile } from "node:fs/promises";
import { chromium, type Page } from "@playwright/test";
import postgres from "postgres";
import { bindParams, type MetricParams } from "../src/lib/metrics/bind";
import { METRICS, type Metric } from "../src/lib/metrics/registry";
import { EXEMPT_SELECTOR, mismatch, strayNumbers, type QueryValue } from "./verify-numbers-core";
import { BASE_URL, pagePaths } from "./verify-pages";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

async function query(metric: Metric, params: MetricParams): Promise<QueryValue> {
  const values = bindParams(metric, params);
  if (metric.kind === "file") {
    const file = await readFile(metric.file, "utf8").catch(() => null);
    return file === null ? null : (JSON.parse(file) as Record<string, number>)[metric.key];
  }
  const [row] = await sql.unsafe<{ value: QueryValue }[]>(metric.sql, values);
  return row?.value;
}

function collect(page: Page) {
  return page.evaluate((exempt) => {
    const metrics = [...document.querySelectorAll("[data-metric]")].map((el) => ({
      id: el.getAttribute("data-metric") ?? "",
      params: el.getAttribute("data-metric-params"),
      value: el.getAttribute("data-value"),
      text: el.textContent ?? "",
    }));
    const main = document.querySelector("main") ?? document.querySelector("#main");
    // Text is gathered per parent: React splits "12 ads" into several text nodes.
    const texts = new Map<Element, string>();
    if (main) {
      const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest(exempt) || !parent.checkVisibility()) continue;
        texts.set(parent, (texts.get(parent) ?? "") + (node.textContent ?? ""));
      }
    }
    return { hasMain: main !== null, metrics, texts: [...texts.values()] };
  }, EXEMPT_SELECTOR);
}

const browser = await chromium.launch();
const failures: string[] = [];
const cache = new Map<string, QueryValue>();
try {
  const names = (
    await sql<{ name: string }[]>`
      select name from skills union select company from ads where closed_at is null`
  ).map((r) => r.name);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let checked = 0;
  for (const { name, path } of await pagePaths(browser)) {
    const response = await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
    if (!response?.ok()) failures.push(`${name}: HTTP ${response?.status()}`);
    const { hasMain, metrics, texts } = await collect(page);
    if (!hasMain) failures.push(`${name}: no <main> content`);
    for (const found of metrics) {
      const metric = METRICS.find((m) => m.id === found.id);
      if (!metric) {
        failures.push(`${name}: unknown metric "${found.id}"`);
        continue;
      }
      const key = `${metric.id} ${found.params ?? ""}`;
      if (!cache.has(key)) {
        try {
          const params = JSON.parse(found.params ?? "{}") as MetricParams;
          cache.set(key, await query(metric, params));
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          failures.push(`${name}: ${key}: ${reason}`);
          continue;
        }
      }
      const why = mismatch(found.value, cache.get(key), found.text);
      if (why) failures.push(`${name}: ${key}: ${why}`);
      else checked += 1;
    }
    let stray = 0;
    for (const text of texts) {
      for (const number of strayNumbers(text, names)) {
        stray += 1;
        const context = text.replace(/\s+/g, " ").trim().slice(0, 80);
        failures.push(`${name}: unsourced number ${number} in "${context}"`);
      }
    }
    console.log(`${name.padEnd(14)} metrics=${metrics.length} unsourced=${stray}`);
  }
  console.log(`${checked} rendered metrics equal their query (${cache.size} distinct)`);
  if (checked === 0) failures.push("no metric was found on any page");
} finally {
  await browser.close();
  await sql.end();
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.error(`verify:numbers: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("verify:numbers: ok");
