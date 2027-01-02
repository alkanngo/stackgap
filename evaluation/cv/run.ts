/** Reads the files of the evaluation and the 12 PDFs, and computes the score. Writes nothing. */
import { readFileSync } from "node:fs";
import {
  adjudicationSchema,
  labelFaults,
  labelFileSchema,
  manifestSchema,
  report,
  type LabelFile,
} from "./core";
import { readCv } from "./engine";

export const HERE = "evaluation/cv";
export const OUT = "data/quality/cv-extraction.json";

export const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
export const { cvs } = manifestSchema.parse(json(`${HERE}/manifest.json`));
export const ids = cvs.map((cv) => cv.id);
export const labels = (name: string) => labelFileSchema.parse(json(`${HERE}/labels/${name}.json`));

export function checked(files: LabelFile[], texts: ReadonlyMap<string, string>) {
  const faults = files.flatMap((file) => labelFaults(file, ids, texts));
  if (faults.length > 0) throw new Error(faults.join("\n"));
  return files;
}

export async function score(date: string) {
  // One after another: pdf.js parses in this process.
  const read = new Map<string, Awaited<ReturnType<typeof readCv>>>();
  for (const id of ids) {
    const bytes = new Uint8Array(readFileSync(`${HERE}/pdf/${id}.pdf`));
    read.set(id, await readCv(bytes, `${id}.pdf`));
  }
  const [a, b] = checked(
    [labels("a"), labels("b")],
    new Map([...read].map(([id, cv]) => [id, cv.text])),
  ) as [LabelFile, LabelFile];
  const result = report({
    cvs,
    a,
    b,
    adjudication: adjudicationSchema.parse(json(`${HERE}/labels/adjudication.json`)),
    predicted: new Map([...read].map(([id, cv]) => [id, cv.skills])),
    extractorVersion: read.get(ids[0]!)!.extractorVersion,
    date,
  });
  // Kept as it was: the import has been changed since, and /methods gives both.
  return { ...result, first: json(`${HERE}/first-score.json`) };
}
