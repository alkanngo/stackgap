/**
 * How fast the Field is on a slow phone: the production build in Chromium, a Pixel 5 with the
 * processor throttled 4x and 6x. `npm run verify:field` (needs `npm run build` and the database).
 *
 * Measured on the live ads, and once more with `FIELD_ADS` of them (8,000, the most the live set
 * may hold). Live data rarely has that many, so for measuring alone the reply of /api/field is
 * then served with real ads repeated. That happens in this script only, and the output says so.
 *
 * FIELD_URL=http://... measures a server that is already running. FIELD_PORT picks the port of
 * the one started here (3230). A goal that is missed is printed and ends with exit code 1.
 */
import { spawn } from "node:child_process";
import { chromium, devices, type Browser, type Page } from "@playwright/test";
import type { FieldPayload } from "../src/contract/field";

const port = Number(process.env.FIELD_PORT ?? 3230);
const url = process.env.FIELD_URL ?? `http://localhost:${port}`;
const PADDED = Number(process.env.FIELD_ADS ?? 8000);
const THROTTLES = [4, 6];
/** The goals, at 4x. */
const GOALS = { frameP95: 34, task: 200, region: 200 };

/** The real ads, over and over, up to `n`. */
function repeated(payload: FieldPayload, n: number): FieldPayload {
  const real = payload.ids.length;
  const out: FieldPayload = {
    ...payload,
    ids: [],
    titles: [],
    companies: [],
    sources: [],
    workplaces: [],
    regions: [],
    languages: [],
    offsets: [0],
    skillIndexes: [],
    halfWeights: [],
  };
  for (let i = 0; i < n; i++) {
    const j = i % real;
    out.ids.push(i < real ? payload.ids[j]! : `${payload.ids[j]!}~${i}`);
    out.titles.push(payload.titles[j]!);
    out.companies.push(payload.companies[j]!);
    out.sources.push(payload.sources[j]!);
    out.workplaces.push(payload.workplaces[j]!);
    out.regions.push(payload.regions[j]!);
    out.languages.push(payload.languages[j]!);
    for (let k = payload.offsets[j]!; k < payload.offsets[j + 1]!; k++) {
      out.skillIndexes.push(payload.skillIndexes[k]!);
      out.halfWeights.push(payload.halfWeights[k]!);
    }
    out.offsets.push(out.skillIndexes.length);
  }
  return out;
}

async function serve() {
  if (process.env.FIELD_URL) return () => {};
  const server = spawn("node_modules/.bin/next", ["start", "-p", String(port)], {
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });
  const stop = () => {
    try {
      process.kill(-server.pid!);
    } catch {
      // gone already
    }
  };
  for (let tries = 0; tries < 100; tries++) {
    await new Promise((done) => setTimeout(done, 300));
    if (server.exitCode !== null) break;
    if (
      await fetch(`${url}/api/field`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return stop;
  }
  stop();
  throw new Error(`no server at ${url}; is there a build, and is the port free?`);
}

/** Long tasks, and the field's landing, noted from the first moment of the page. */
const PROBE = `
  window.__tasks = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__tasks.push([e.startTime, e.duration]);
  }).observe({ type: "longtask", buffered: true });
  /** Resolves with the time at which the field (not one marked old) has its dots in place. */
  window.__landed = (frames) => new Promise((done) => {
    let last = performance.now();
    const step = (now) => {
      frames?.push(now - last);
      last = now;
      const field = document.querySelector("[data-field]:not([data-old])");
      if (field?.dataset.flight === "landed") done(performance.now());
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
`;

type Tasks = [number, number][];
const since = (page: Page, from: number) =>
  page.evaluate(
    (at) => (window as unknown as { __tasks: Tasks }).__tasks.filter(([start]) => start >= at - 1),
    from,
  );
const longest = (tasks: Tasks) => Math.round(Math.max(0, ...tasks.map(([, d]) => d)));
const quantile = (values: number[], q: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(q * values.length))]!;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function measure(browser: Browser, throttle: number, ads: FieldPayload | null) {
  const context = await browser.newContext({ ...devices["Pixel 5"] });
  const page = await context.newPage();
  if (ads) {
    const body = JSON.stringify(ads);
    await page.route("**/api/field", (route) =>
      route.fulfill({ contentType: "application/json", body }),
    );
  }
  await page.addInitScript(PROBE);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });

  await page.goto(url, { waitUntil: "commit" });
  await page.waitForSelector('[data-field][data-flight="landed"]', { timeout: 120_000 });
  const dots = await page.evaluate("performance.now()");
  await wait(1500);
  const loading = await since(page, 0);

  // a tap on a dot, until its card is there
  const box = (await page.locator('[data-dots="one"]').boundingBox())!;
  await page.evaluate(() => {
    const w = window as unknown as { __tap: Promise<number> };
    w.__tap = new Promise((done) => {
      let from = 0;
      addEventListener("pointerdown", () => (from = performance.now()), {
        once: true,
        capture: true,
      });
      new MutationObserver((_, observer) => {
        if (!document.querySelector('[aria-label="Selected ad"]')) return;
        observer.disconnect();
        // once it has been painted
        requestAnimationFrame(() => setTimeout(() => done(performance.now() - from)));
      }).observe(document.body, { childList: true, subtree: true });
    });
  });
  await page.touchscreen.tap(box.x + 4, box.y + 4);
  const tap = await page.evaluate(() => (window as unknown as { __tap: Promise<number> }).__tap);
  await page.getByRole("button", { name: "Close" }).click();
  await wait(800);

  // a skill added: every frame until the dots are in
  const pill = page.locator(".field-row .field-pill").first();
  await pill.scrollIntoViewIfNeeded();
  await wait(600);
  const crossing = await pill.evaluate(async (button) => {
    const w = window as unknown as { __landed: (frames: number[]) => Promise<number> };
    const field = document.querySelector<HTMLElement>("[data-field]")!;
    const from = performance.now();
    (button as HTMLElement).click();
    // it sets out in the frames that follow
    while (field.dataset.flight === "landed" && performance.now() - from < 3000) {
      await new Promise(requestAnimationFrame);
    }
    const frames: number[] = [];
    await w.__landed(frames);
    return { from, frames: frames.slice(1) };
  });
  await wait(1000);
  const afterAdd = await since(page, crossing.from);

  // another region, and back: until its dots are drawn
  const regions: number[] = [];
  const regionTasks: Tasks = [];
  for (const region of ["europe", "worldwide", "north-america", "worldwide"]) {
    const { from, took } = await page.evaluate(async (value) => {
      const w = window as unknown as { __landed: () => Promise<number> };
      document.querySelector<HTMLElement>("[data-field]")!.dataset.old = "";
      const select = document.querySelector<HTMLSelectElement>("select[name=region]")!;
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      const from = performance.now();
      set.call(select, value);
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return { from, took: (await w.__landed()) - from };
    }, region);
    regions.push(took);
    await wait(800);
    regionTasks.push(...(await since(page, from)));
  }

  await context.close();
  return {
    dots: Math.round(dots as number),
    loadTasks: loading.map(([, d]) => Math.round(d)),
    tap: Math.round(tap),
    frames: crossing.frames.length,
    median: Math.round(quantile(crossing.frames, 0.5)),
    p95: Math.round(quantile(crossing.frames, 0.95)),
    slow: Math.round(
      (100 * crossing.frames.filter((f) => f > 50).length) / Math.max(1, crossing.frames.length),
    ),
    addTask: longest(afterAdd),
    region: Math.round(Math.max(...regions)),
    regionTimes: regions.map(Math.round),
    regionTask: longest(regionTasks),
  };
}

const stop = await serve();
const browser = await chromium.launch();
const missed: string[] = [];
try {
  const live = (await (await fetch(`${url}/api/field`)).json()) as FieldPayload;
  const sets: [string, FieldPayload | null][] = [[`${live.ids.length} live ads`, null]];
  if (live.ids.length < PADDED) {
    sets.push([
      `${PADDED} ads (MEASURING ONLY: the ${live.ids.length} real ads, some repeated)`,
      repeated(live, PADDED),
    ]);
  }
  for (const throttle of THROTTLES) {
    for (const [name, ads] of sets) {
      const m = await measure(browser, throttle, ads);
      console.log(`\nPixel 5, processor ${throttle}x slower, ${name}`);
      console.log(`  dots in place after load: ${m.dots} ms`);
      console.log(`  long tasks while loading (ms): ${m.loadTasks.join(", ") || "none"}`);
      console.log(`  tap on a dot to its card: ${m.tap} ms`);
      console.log(
        `  crossing after adding a skill: ${m.frames} frames, median ${m.median} ms, ` +
          `95th ${m.p95} ms, over 50 ms ${m.slow} %, longest task ${m.addTask} ms`,
      );
      console.log(
        `  region change to dots: ${m.regionTimes.join(", ")} ms, longest task ${m.regionTask} ms`,
      );
      if (throttle !== 4) continue;
      const over = (what: string, value: number, goal: number) =>
        value > goal && missed.push(`${name}: ${what} ${value} ms (goal ${goal})`);
      over("95th percentile frame in the crossing", m.p95, GOALS.frameP95);
      over("longest task after adding a skill", m.addTask, GOALS.task);
      over("region change", m.region, GOALS.region);
      over("longest task in a region change", m.regionTask, GOALS.task);
    }
  }
} finally {
  await browser.close();
  stop();
}
console.log(
  missed.length ? `\nGoals missed at 4x:\n  ${missed.join("\n  ")}` : "\nGoals met at 4x.",
);
process.exit(missed.length ? 1 : 0);
