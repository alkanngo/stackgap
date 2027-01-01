/**
 * node --import tsx evaluation/cv/score.ts [--check <a|b> | --disagreements]
 *
 * Without an option it reads the 12 PDFs as the site does, compares the skills with the adjudicated
 * labels and writes data/quality/cv-extraction.json. The options need no engine: they check one
 * labeller's file, and list what the two labellers disagree on, against the pdftotext output that
 * build.sh leaves in evidence/cv-text/.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  adjudicationSchema,
  disagreements,
  labelFaults,
  labelFileSchema,
  manifestSchema,
  report,
  type LabelFile,
} from "./core";
import { readCv } from "./engine";

const HERE = "evaluation/cv";
const OUT = "data/quality/cv-extraction.json";

const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const { cvs } = manifestSchema.parse(json(`${HERE}/manifest.json`));
const ids = cvs.map((cv) => cv.id);
const labels = (name: string) => labelFileSchema.parse(json(`${HERE}/labels/${name}.json`));
const plainTexts = () =>
  new Map(ids.map((id) => [id, readFileSync(`evidence/cv-text/${id}.txt`, "utf8")]));

function checked(files: LabelFile[], texts: ReadonlyMap<string, string>) {
  const faults = files.flatMap((file) => labelFaults(file, ids, texts));
  if (faults.length > 0) throw new Error(faults.join("\n"));
  return files;
}

async function main() {
  const check = process.argv.indexOf("--check");
  if (check !== -1) {
    checked([labels(process.argv[check + 1] ?? "")], plainTexts());
    console.log("The file is in order.");
    return;
  }
  if (process.argv.includes("--disagreements")) {
    const [a, b] = checked([labels("a"), labels("b")], plainTexts()) as [LabelFile, LabelFile];
    console.log(JSON.stringify(disagreements(a, b, ids), null, 2));
    return;
  }

  const read = new Map(
    await Promise.all(
      ids.map(async (id) => {
        const bytes = new Uint8Array(readFileSync(`${HERE}/pdf/${id}.pdf`));
        return [id, await readCv(bytes, `${id}.pdf`)] as const;
      }),
    ),
  );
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
    date: new Date().toISOString().slice(0, 10),
  });
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  const { precision, recall, f1, tp, fp, fn, agreement } = result;
  console.log({ precision, recall, f1, tp, fp, fn, agreement });
}

await main();
