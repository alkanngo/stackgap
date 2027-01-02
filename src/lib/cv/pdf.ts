/**
 * The text of a PDF, read with pdf.js in this browser. Text only: nothing is rendered, no script of
 * the file runs, and nothing of it is logged.
 */
import { linesOfPage, type Item } from "./lines";
import type { CvProblem } from "./types";

export type PdfText =
  { ok: true; text: string; pages: number; pagesRead: number } | { ok: false; problem: CvProblem };

const MAX_PAGES = 30;
const ANSWER_MS = 30_000;
/** Fewer letters than this in the whole file: pictures of pages, as a scanner makes them. */
const MIN_LETTERS = 20;

class Problem extends Error {
  constructor(readonly problem: CvProblem) {
    super(problem);
  }
}

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

/** Rejects when the signal is aborted or nothing has come of `work` in 30 seconds. */
async function answered<T>(
  work: Promise<T>,
  late: CvProblem,
  signal: AbortSignal | undefined,
): Promise<T> {
  let stop = () => {};
  const given = new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Problem(late)), ANSWER_MS);
    const abort = () => reject(signal!.reason);
    signal?.addEventListener("abort", abort);
    stop = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    if (signal?.aborted) abort();
  });
  try {
    return await Promise.race([work, given]);
  } finally {
    stop();
  }
}

/**
 * The worker, served from our own domain. It is started here rather than by pdf.js, which would
 * answer a script that cannot be loaded by parsing on the page itself.
 */
function startWorker(): { worker: Worker; ready: Promise<void> } {
  const url = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url);
  const worker = new Worker(url, { type: "module" });
  const ready = new Promise<void>((resolve, reject) => {
    worker.addEventListener("message", () => resolve(), { once: true });
    worker.addEventListener("error", () => reject(new Problem("unavailable")), { once: true });
  });
  return { worker, ready };
}

async function readPages(
  pdfjs: PdfJs,
  doc: Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>,
): Promise<{ text: string; pages: number; pagesRead: number }> {
  const pagesRead = Math.min(doc.numPages, MAX_PAGES);
  const lines: string[] = [];
  for (let number = 1; number <= pagesRead; number++) {
    const page = await doc.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    // Text turned a quarter or half round is laid out by itself, as if the page were turned.
    const turns: Item[][] = [[], [], [], []];
    for (const item of (await page.getTextContent()).items) {
      if (!("str" in item)) continue;
      const [a, b, c, d, x, y] = pdfjs.Util.transform(viewport.transform, item.transform);
      const turn = Math.abs(b!) > Math.abs(a!) ? (b! < 0 ? 1 : 3) : a! < 0 ? 2 : 0;
      const [u, v] = [
        [x!, y!],
        [-y!, x!],
        [-x!, -y!],
        [y!, -x!],
      ][turn]!;
      const size = Math.hypot(c!, d!);
      turns[turn]!.push({ str: item.str, x: u!, y: v!, width: item.width, size });
    }
    for (const items of turns) {
      const found = linesOfPage(items);
      if (found.length) lines.push(...(lines.length ? [""] : []), ...found);
    }
    // What was typed into a form is not part of the page's text.
    const fields = (await page.getAnnotations())
      .filter((a) => a.fieldType === "Tx" && typeof a.fieldValue === "string" && a.fieldValue)
      .sort((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0]);
    lines.push(...fields.flatMap((a) => ["", ...(a.fieldValue as string).split(/\r\n?|\n/)]));
    page.cleanup();
  }
  return { text: lines.join("\n"), pages: doc.numPages, pagesRead };
}

async function parse(file: File, signal: AbortSignal | undefined): Promise<PdfText> {
  let pdfjs: PdfJs;
  let started: ReturnType<typeof startWorker> | undefined;
  try {
    pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    // Node, where the tests run, has no Worker; pdf.js then parses in place.
    if (typeof Worker !== "undefined") started = startWorker();
  } catch {
    throw new Problem("unavailable");
  }
  let task: ReturnType<PdfJs["getDocument"]> | undefined;
  let pdfWorker: InstanceType<PdfJs["PDFWorker"]> | undefined;
  try {
    if (started) {
      await answered(started.ready, "unavailable", signal);
      pdfWorker = new pdfjs.PDFWorker({ port: started.worker as unknown as null, verbosity: 0 });
    }
    const data = new Uint8Array(await file.arrayBuffer());
    signal?.throwIfAborted();
    task = pdfjs.getDocument({
      data,
      worker: pdfWorker,
      verbosity: pdfjs.VerbosityLevel.ERRORS,
      disableFontFace: true,
      useSystemFonts: false,
      enableXfa: false,
      useWasm: false,
      useWorkerFetch: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
    });
    const read = await answered(
      task.promise.then((doc) => readPages(pdfjs, doc)),
      "broken",
      signal,
    );
    const letters = read.text.match(/\p{L}/gu)?.length ?? 0;
    return letters < MIN_LETTERS ? { ok: false, problem: "no-text" } : { ok: true, ...read };
  } finally {
    // A worker that is stuck never answers a request to stop, so it is ended after that.
    const destroyed = task?.destroy().catch(() => {});
    await Promise.race([destroyed, new Promise((done) => setTimeout(done, 500))]);
    pdfWorker?.destroy();
    started?.worker.terminate();
  }
}

export async function readPdf(file: File, signal?: AbortSignal): Promise<PdfText> {
  signal?.throwIfAborted();
  let head: string;
  try {
    head = await file.slice(0, 1024).text();
  } catch {
    // A folder that was dropped, or a file that has gone since it was chosen.
    return { ok: false, problem: "not-pdf" };
  }
  if (!head.includes("%PDF-")) {
    const named = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    return { ok: false, problem: named ? "broken" : "not-pdf" };
  }
  try {
    return await parse(file, signal);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Problem) return { ok: false, problem: error.problem };
    const locked = error instanceof Error && error.name === "PasswordException";
    return { ok: false, problem: locked ? "locked" : "broken" };
  }
}
