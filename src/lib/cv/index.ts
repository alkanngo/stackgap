/**
 * Reads a CV in the browser. Light on purpose: pdf.js and the extractor are loaded only when a CV
 * is handed over. Both functions resolve with a result for every CV; they reject only when
 * `signal` is aborted, with its reason.
 */
import { MAX_CV_BYTES, type CvProblem, type CvResult } from "./types";

export * from "./types";

const failed = (problem: CvProblem): CvResult => ({ ok: false, problem });

export async function readCvFile(file: File, signal?: AbortSignal): Promise<CvResult> {
  signal?.throwIfAborted();
  if (file.size > MAX_CV_BYTES) return failed("too-big");
  let pdf: typeof import("./pdf");
  try {
    pdf = await import("./pdf");
  } catch {
    return failed("unavailable");
  }
  const read = await pdf.readPdf(file, signal);
  signal?.throwIfAborted();
  if (!read.ok) return failed(read.problem);
  const result = await readCvText(read.text);
  signal?.throwIfAborted();
  if (result.ok && read.pages > read.pagesRead) {
    return { ...result, pagesRead: read.pagesRead, pages: read.pages };
  }
  return result;
}

export async function readCvText(text: string): Promise<CvResult> {
  if (text.length > MAX_CV_BYTES) return failed("too-big");
  if (!/\p{L}/u.test(text)) return failed("no-text");
  let extractor: typeof import("../extract/cv");
  try {
    extractor = await import("../extract/cv");
  } catch {
    return failed("unavailable");
  }
  const skills = extractor.extractCv(text);
  return skills.length ? { ok: true, skills } : failed("no-skills");
}
