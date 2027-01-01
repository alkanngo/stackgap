/**
 * The one place the evaluation touches the site's CV import: score.ts reads each PDF through it.
 * Not wired yet. Replace the body with the engine's file reader (`readCvFile` in src/lib/cv, or
 * the function beneath it that runs in Node) once the engine is merged.
 */
export interface Read {
  /** The PDF's text as the site reads it. */
  text: string;
  /** The skill slugs the site finds in it. */
  skills: string[];
  extractorVersion: number;
}

export async function readCv(bytes: Uint8Array, name: string): Promise<Read> {
  throw new Error(`the CV engine is not wired up: ${name} (${bytes.length} bytes) was not read`);
}
