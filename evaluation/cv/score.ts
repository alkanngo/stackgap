/**
 * node --import tsx evaluation/cv/score.ts [--check <a|b> | --disagreements]
 *
 * Without an option it reads the 12 PDFs as the site does, compares the skills with the adjudicated
 * labels and writes data/quality/cv-extraction.json. The options check one labeller's file, and
 * list what the two labellers disagree on. All three check the labels' evidence against the
 * pdftotext output that build.sh leaves in evidence/cv-text/ (run it first).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { disagreements, labelFaults, type LabelFile } from "./core";
import { ids, labels, OUT, score } from "./run";

const plainTexts = () =>
  new Map(ids.map((id) => [id, readFileSync(`evidence/cv-text/${id}.txt`, "utf8")]));

function checked(files: LabelFile[]) {
  const texts = plainTexts();
  const faults = files.flatMap((file) => labelFaults(file, ids, texts));
  if (faults.length > 0) throw new Error(faults.join("\n"));
  return files;
}

async function main() {
  const check = process.argv.indexOf("--check");
  if (check !== -1) {
    checked([labels(process.argv[check + 1] ?? "")]);
    console.log("The file is in order.");
    return;
  }
  if (process.argv.includes("--disagreements")) {
    const [a, b] = checked([labels("a"), labels("b")]) as [LabelFile, LabelFile];
    console.log(JSON.stringify(disagreements(a, b, ids), null, 2));
    return;
  }

  checked([labels("a"), labels("b")]);
  const result = await score(new Date().toISOString().slice(0, 10));
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  const { precision, recall, f1, tp, fp, fn, agreement } = result;
  console.log({ precision, recall, f1, tp, fp, fn, agreement });
}

await main();
