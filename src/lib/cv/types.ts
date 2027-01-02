/** What the CV reader gives the page. Nothing here is stored or sent anywhere. */

export type CvProblem =
  "not-pdf" | "too-big" | "locked" | "broken" | "no-text" | "no-skills" | "unavailable";

/** One skill found, the line of the CV that names it, and where in that line [start, end). */
export type FoundSkill = { slug: string; line: string; at: readonly [number, number] };

export type CvResult =
  | {
      ok: true;
      skills: FoundSkill[];
      /** set when only the first pages were read */
      pagesRead?: number;
      pages?: number;
    }
  | { ok: false; problem: CvProblem };

export const MAX_CV_BYTES = 10 * 1024 * 1024;
