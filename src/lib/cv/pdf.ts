import type { CvProblem } from "./types";

export type PdfText =
  { ok: true; text: string; pages: number; pagesRead: number } | { ok: false; problem: CvProblem };

export async function readPdf(file: File, signal?: AbortSignal): Promise<PdfText> {
  signal?.throwIfAborted();
  return { ok: false, problem: file.size ? "unavailable" : "not-pdf" };
}
