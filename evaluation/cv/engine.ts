/**
 * The one place the evaluation touches the site's CV import. The skills come from `readCvFile`, the
 * call the front page makes with the file a visitor chooses; the text, which the labels' evidence
 * is checked against, from the PDF reader beneath it, cleaned as the extractor cleans it.
 */
import { readCvFile } from "../../src/lib/cv";
import { cleanText } from "../../src/lib/cv/lines";
import { readPdf } from "../../src/lib/cv/pdf";
import { EXTRACTOR_VERSION } from "../../src/lib/extract";

export interface Read {
  /** The PDF's text as the site's extractor sees it. */
  text: string;
  /** The skill slugs the site finds in it. */
  skills: string[];
  extractorVersion: number;
}

export async function readCv(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<Read> {
  const file = new File([bytes], name, { type: "application/pdf" });
  const pdf = await readPdf(file);
  if (!pdf.ok) throw new Error(`${name}: ${pdf.problem}`);
  const result = await readCvFile(file);
  if (!result.ok && result.problem !== "no-skills") throw new Error(`${name}: ${result.problem}`);
  return {
    text: cleanText(pdf.text),
    skills: result.ok ? result.skills.map((s) => s.slug) : [],
    extractorVersion: EXTRACTOR_VERSION,
  };
}
