/**
 * Text that overlaps, is covered (also by the dots of a canvas) or is cut off, and pages that
 * scroll sideways, on every page of a running production build. No list of accepted faults.
 * LAYOUT_WIDTHS=390,1440 narrows the run; LAYOUT_BROWSER=webkit runs it in WebKit; LAYOUT_SWEEP=0
 * leaves out the sweep of the front page over likely stacks.
 */
import { chromium, webkit, type BrowserContext, type Page } from "@playwright/test";
import { blockWebFont } from "../e2e/pages";
import { crowdedButtons, misshapenButtons, SWEEP_WIDTHS, sweptStacks } from "../e2e/stacks";
import { findFaults, KINDS, prepare, scrollThrough, type Fault } from "./verify-layout-check";
import { selfTest } from "./verify-layout-selftest";
import { BASE_URL, openPage, pagePaths, type PagePath } from "./verify-pages";

const WIDTHS = (process.env.LAYOUT_WIDTHS ?? "320,390,640,768,1024,1280,1440,1920")
  .split(",")
  .map(Number);
/** Also seen with the web font refused, so that the fallback font's metrics are covered. */
const BLOCKED_WIDTHS = [390, 1440].filter((w) => WIDTHS.includes(w));
const STACK_KEY = "stackgap:simulator:v1";
const ENGINE = process.env.LAYOUT_BROWSER === "webkit" ? webkit : chromium;
/** The made-up ads of the e2e snapshot (e2e/README.md): checked where the database has them. */
const EDGE_ADS = [1, 2, 3, 4, 5].map((n) => `platsbanken:edge-${n}`);

/** The dots have arrived and nothing is still moving. */
async function settle(page: Page) {
  // only the Field has dots; they arrive after their data
  if (new URL(page.url()).pathname === "/") {
    await page.locator('[role="application"][data-flight="landed"]').waitFor();
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running"),
  );
}

interface State {
  name: string;
  path: string;
  /** The stack to start with, instead of the example one. */
  stack?: string[];
  act?: (page: Page) => Promise<unknown>;
}

/** The edge ads that this database holds; none outside the tests' own. */
async function edgeAds(): Promise<string[]> {
  const found = await Promise.all(
    EDGE_ADS.map(async (id) => {
      const response = await fetch(`${BASE_URL}/jobs/${encodeURIComponent(id)}`);
      return response.ok ? id : null;
    }),
  );
  return found.filter((id) => id !== null);
}

async function states(pages: PagePath[]): Promise<State[]> {
  const response = await fetch(`${BASE_URL}/api/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ skills { slug ads } }" }),
  });
  const { data } = (await response.json()) as { data: { skills: { slug: string; ads: number }[] } };
  const top = data.skills.sort((a, b) => b.ads - a.ads || a.slug.localeCompare(b.slug));
  const slugs = top.map((s) => s.slug);
  return [
    ...pages.map(({ name, path }) => ({ name, path })),
    ...(await edgeAds()).map((id, i) => ({
      name: `/jobs edge-${i + 1}`,
      path: `/jobs/${encodeURIComponent(id)}`,
    })),
    { name: "/ empty", path: "/", stack: [] },
    { name: "/ 1 skill", path: "/", stack: slugs.slice(0, 1) },
    { name: "/ 12 skills", path: "/", stack: slugs.slice(0, 12) },
    {
      name: "/ best added",
      path: "/",
      act: async (page) => {
        await page.locator('.field-row[data-slot="0"] .field-pill').click();
        await page.getByTestId("done").waitFor();
      },
    },
    { name: "/jobs saved", path: "/jobs?view=saved" },
  ];
}

/** Gives the context's visitor saved ads, so that the saved view has rows: three, and edge ads. */
async function saveAds(context: BrowserContext) {
  const post = async (query: string, variables?: Record<string, unknown>) => {
    const response = await context.request.post(`${BASE_URL}/api/graphql`, {
      data: { query, variables },
    });
    const body = (await response.json()) as { data?: unknown; errors?: unknown };
    if (!body.data || body.errors) throw new Error(`GraphQL: ${JSON.stringify(body.errors)}`);
    return body.data;
  };
  const { jobs } = (await post("{ jobs(first: 3) { edges { node { id } } } }")) as {
    jobs: { edges: { node: { id: string } }[] };
  };
  for (const id of [...jobs.edges.map((edge) => edge.node.id), ...(await edgeAds())]) {
    await post("mutation ($id: ID!) { saveJob(id: $id) { id } }", { id });
  }
}

const started = Date.now();
const browser = await ENGINE.launch();
let total = 0;
try {
  const wrong = await selfTest(browser);
  if (wrong.length) throw new Error(`the self-test failed:\n${wrong.join("\n")}`);
  console.log("self-test: every kind of fault is found, and none where there is none");

  const all = await states(await pagePaths(browser));
  const jobs = [
    ...WIDTHS.map((width) => ({ width, blocked: false })),
    ...BLOCKED_WIDTHS.map((width) => ({ width, blocked: true })),
  ];
  const reports: string[][] = [];

  const run = async ({ width, blocked }: (typeof jobs)[number]) => {
    const lines: string[] = [];
    const context = await browser.newContext({
      viewport: { width, height: width < 640 ? 844 : 900 },
      colorScheme: "light",
      reducedMotion: "reduce",
      // as for verify-pages: keeps this run out of the shared rate limit
      extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${(width % 200) + (blocked ? 40 : 1)}` },
    });
    if (blocked) await blockWebFont(context);
    await saveAds(context);
    for (const state of all) {
      const page = await context.newPage();
      await prepare(page);
      await page.addInitScript(
        ([key, stack]) => {
          if (stack) localStorage.setItem(key!, stack);
          else localStorage.removeItem(key!);
        },
        [STACK_KEY, state.stack ? JSON.stringify({ v: 1, skills: state.stack }) : null],
      );
      await openPage(page, state.path);
      await settle(page);
      if (state.act) {
        await state.act(page);
        await settle(page);
      }
      await scrollThrough(page);
      await settle(page);
      const faults = await findFaults(page);
      await page.close();
      total += faults.length;
      const count = (kind: Fault["kind"]) => faults.filter((f) => f.kind === kind).length;
      const label = `${state.name.padEnd(14)} ${String(width).padStart(4)} ${blocked ? "no-font" : "light  "}`;
      lines.push(`${label} ${KINDS.map((k) => `${k}=${count(k)}`).join(" ")}`);
      for (const f of faults) {
        lines.push(
          `  FAIL ${state.name} ${width}${blocked ? " no-font" : ""} ${f.kind}: ${f.detail}`,
        );
      }
    }
    await context.close();
    return lines;
  };

  // two at a time: the machine is shared
  let next = 0;
  await Promise.all(
    [0, 1].map(async () => {
      while (next < jobs.length) {
        const i = next++;
        reports[i] = await run(jobs[i]!);
      }
    }),
  );
  console.log(reports.flat().join("\n"));

  // the page with each likely stack: the four kinds of fault, and buttons that lose their shape
  const stacks = process.env.LAYOUT_SWEEP === "0" ? [] : await sweptStacks(BASE_URL);
  const sweep = async (width: number) => {
    const context = await browser.newContext({
      viewport: { width, height: width < 640 ? 844 : 900 },
      colorScheme: "light",
      reducedMotion: "reduce",
      extraHTTPHeaders: { "x-forwarded-for": `198.51.101.${width % 200}` },
    });
    const lines: string[] = [];
    for (const stack of stacks) {
      const page = await context.newPage();
      await prepare(page);
      await page.addInitScript(
        ([key, value]) => localStorage.setItem(key!, value!),
        [STACK_KEY, JSON.stringify({ v: 1, skills: stack })],
      );
      await openPage(page, "/");
      await settle(page);
      const faults = [
        ...(await findFaults(page)).map((f) => `${f.kind}: ${f.detail}`),
        ...(await misshapenButtons(page)).map((button) => `button: ${button}`),
        ...(await crowdedButtons(page)),
      ];
      await page.close();
      total += faults.length;
      const name = stack.join(" + ") || "no skills";
      lines.push(...faults.map((fault) => `  FAIL ${name} ${width} ${fault}`));
    }
    await context.close();
    console.log(
      [`sweep ${width}: ${stacks.length} stacks, ${lines.length} faults`, ...lines].join("\n"),
    );
  };
  // two at a time here too
  for (let i = 0; i < SWEEP_WIDTHS.length; i += 2) {
    await Promise.all(SWEEP_WIDTHS.slice(i, i + 2).map(sweep));
  }
} finally {
  await browser.close();
}
console.log(`verify:layout: ${total} faults in ${Math.round((Date.now() - started) / 1000)} s`);
if (total > 0) process.exit(1);
