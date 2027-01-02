/**
 * "Your CV never leaves your browser", proved: an import of an invented CV full of unmistakable
 * words, and then every request, message, store and corner of the page searched for them.
 */
import { readFileSync } from "node:fs";
import type { Page, Request } from "@playwright/test";
import { choose, confirmBox, cvFile, importCv, pasteBox, seeMatches } from "./cv-helpers";
import { landed, open, whose } from "./field-helpers";
import { expect, test } from "./fixtures";

/** As they stand in e2e/cv/make.py, and so in `cv.pdf`. */
const MARKERS = [
  "Quilla",
  "Vantongeren",
  "quilla.vantongeren@example.com",
  "070-174 06 05",
  "0701740605",
  "Zebrakvarnsgatan",
  "Fiktivstad",
  "Ombrellon",
  "violet lighthouse",
];
/** The name a file is given: nobody is to learn it either. */
const FILE_NAME = "quilla-vantongeren-cv-2026.pdf";

const PASTED = [
  "Quilla Vantongeren, quilla.vantongeren@example.com, 070-174 06 05",
  "Zebrakvarnsgatan 47, 123 45 Fiktivstad",
  "Ombrellon Fictive Dynamics AB",
  "Rehearsed marmalade logistics beside the violet lighthouse.",
  "Five years of Python with PostgreSQL.",
].join("\n");

/** Every way a marker might be written on the wire or in a store. */
function forms(marker: string): string[] {
  const bytes = Buffer.from(marker);
  // base64 of a piece inside a longer text, at each of its three alignments, whole groups only
  const base64 = [0, 1, 2].map((skip) => {
    const part = bytes.subarray(skip, skip + Math.floor((bytes.length - skip) / 3) * 3);
    return part.toString("base64");
  });
  const hex = bytes.toString("hex");
  return [
    marker,
    marker.replaceAll(" ", "+"),
    encodeURIComponent(marker),
    encodeURI(marker),
    ...base64,
    ...base64.map((b) => b.replaceAll("+", "-").replaceAll("/", "_")),
    hex,
  ].filter((form) => form.length >= 6);
}

/** Which of the markers, in any of their forms, stand in any of the records. */
function scan(records: readonly string[]): string[] {
  const all = records.join("\n").toLowerCase();
  return [...MARKERS, FILE_NAME].filter((marker) =>
    forms(marker).some((form) => all.includes(form.toLowerCase())),
  );
}

interface Seen {
  requests: { url: string; method: string; record: string }[];
  console: string[];
}

/** Records from before the page is opened: every request of the context, and every message. */
function watch(page: Page): { seen: Seen; done: () => Promise<void> } {
  const seen: Seen = { requests: [], console: [] };
  const pending: Promise<void>[] = [];
  // the context hears its workers' requests and beacons too
  page.context().on("request", (request: Request) => {
    const entry = { url: request.url(), method: request.method(), record: "" };
    seen.requests.push(entry);
    pending.push(
      request
        .allHeaders()
        .catch(() => request.headers())
        .then((headers) => {
          entry.record = [
            request.method(),
            request.url(),
            JSON.stringify(headers),
            request.postDataBuffer()?.toString("utf8") ?? "",
          ].join(" ");
        }),
    );
  });
  page.context().on("console", (message) => seen.console.push(message.text()));
  page.on("pageerror", (error) => seen.console.push(`${error.message} ${error.stack}`));
  page.on("websocket", (socket) => {
    seen.requests.push({ url: socket.url(), method: "SOCKET", record: socket.url() });
  });
  return { seen, done: async () => void (await Promise.all(pending)) };
}

/** Everything the page holds on to, in the browser's stores and on the screen. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const databases = (await indexedDB.databases?.()) ?? [];
    const cached: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        cached.push(name, request.url, (await response?.text()) ?? "");
      }
    }
    return [
      JSON.stringify(localStorage),
      JSON.stringify(sessionStorage),
      JSON.stringify(databases),
      document.cookie,
      ...cached,
      JSON.stringify(history.state),
      location.href,
      window.name,
      document.title,
      document.documentElement.outerHTML,
      ...[...document.querySelectorAll("input, textarea")].map(
        (field) => (field as HTMLInputElement).value,
      ),
    ];
  });

test("the scanner finds a marker planted in a request, in every form", async () => {
  expect(scan(["GET https://ours.example/api/field {}"])).toEqual([]);
  for (const marker of [...MARKERS, FILE_NAME]) {
    const planted = [
      `https://elsewhere.example/?q=${marker}`,
      `https://elsewhere.example/?q=${encodeURIComponent(marker)}`,
      `POST /log {"b":"${Buffer.from(`name: ${marker}; more`).toString("base64")}"}`,
      `x-data: ${Buffer.from(marker).toString("hex")}`,
    ];
    for (const record of planted) expect(scan([record]), record).toContain(marker);
  }
});

test("nothing of a CV leaves the browser or is kept, by file or by paste", async ({
  page,
  baseURL,
  context,
}) => {
  const { seen, done } = watch(page);
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await open(page);
  await page.waitForLoadState("networkidle");
  const atLoad = seen.requests.length;
  expect(workers).toEqual([]);

  await choose(page, {
    name: FILE_NAME,
    mimeType: "application/pdf",
    buffer: readFileSync(cvFile("cv")),
  });
  await expect(confirmBox(page)).toBeVisible();
  // while the list is open the words of the found skills are on the screen, and nothing else:
  // what is searched for never stood on their lines
  expect(scan(await kept(page))).toEqual([]);
  await seeMatches(page).click();
  await expect(whose(page)).toHaveText("My skills");
  await landed(page);
  await page.waitForLoadState("networkidle");
  const afterFile = seen.requests.length;
  expect(scan(await kept(page))).toEqual([]);

  await page.getByRole("button", { name: "Replace with a CV" }).click();
  await page.getByRole("button", { name: "Paste text instead" }).click();
  await pasteBox(page).fill(PASTED);
  await page.getByRole("button", { name: "Find my skills" }).click();
  await seeMatches(page).click();
  await expect(confirmBox(page)).toHaveCount(0);
  await landed(page);
  await page.waitForLoadState("networkidle");
  // a beacon or a late report would have been sent by now
  await page.waitForTimeout(1000);
  await done();

  expect(scan(await kept(page))).toEqual([]);
  expect(scan(seen.requests.map((r) => r.record))).toEqual([]);
  expect(scan(seen.console)).toEqual([]);
  expect(scan([JSON.stringify(await context.cookies())])).toEqual([]);
  // the recording did record
  expect(seen.requests.filter((r) => r.record.includes("/api/field")).length).toBeGreaterThan(0);

  const ours = new URL(baseURL!).origin;
  const strangers = seen.requests.filter(
    (r) =>
      !r.url.startsWith("blob:") && !r.url.startsWith("data:") && new URL(r.url).origin !== ours,
  );
  expect(strangers.map((r) => r.url)).toEqual([]);
  expect(seen.requests.filter((r) => r.method !== "GET").map((r) => r.url)).toEqual([]);

  // pdf.js, its worker and the CV's extractor came from our origin, and only once a file was
  // chosen: none is in the first load. The build names files by a hash, so they are known by what
  // they hold.
  expect(workers.length).toBeGreaterThan(0);
  for (const url of workers) expect(new URL(url).origin).toBe(ours);
  const holds = async (urls: string[]) => {
    const found = new Set<string>();
    for (const url of new Set(urls.filter((url) => /\.m?js($|[?#])/.test(url)))) {
      const script = await (await page.request.get(url)).text();
      if (/GlobalWorkerOptions/.test(script)) found.add("reader");
      if (/WorkerMessageHandler/.test(script)) found.add("worker");
      if (/referees\|referenser/.test(script)) found.add("extractor");
    }
    return [...found].sort();
  };
  const urls = seen.requests.map((r) => r.url);
  expect(await holds(urls.slice(0, atLoad))).toEqual([]);
  expect(await holds(urls.slice(atLoad, afterFile))).toEqual(["extractor", "reader", "worker"]);
});

test("after a reload only the skills are there", async ({ page }) => {
  await open(page);
  await importCv(page);
  await page.reload();
  await landed(page);
  await expect(whose(page)).toHaveText("My skills");
  expect(scan(await kept(page))).toEqual([]);
});
