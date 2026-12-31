import { z } from "zod";
import {
  HALF_WEIGHT,
  SOURCES,
  WORKPLACES,
  countSchema,
  instantSchema,
  liveWindowSchema,
  skillSchema,
} from "./core";

export const FIELD_PAYLOAD_VERSION = 2;

/**
 * `GET /api/field`: every live ad, columnar to keep it small.
 *
 * Ad `i` (0 <= i < ids.length) is described by element `i` of `ids`, `titles`,
 * `companies`, `sources` and `workplaces`. `sources[i]` indexes `SOURCES` and
 * `workplaces[i]` indexes `WORKPLACES`. `regions[i]` is a bitmask (1
 * north-america, 2 europe, 4 sweden, 8 asia-pacific, 16 remote; see
 * `src/lib/regions.ts`). `languages[i]` indexes `languageCodes`, -1 when unknown.
 * `window` says which publication dates the live set holds.
 *
 * Its skills are the slice `offsets[i] .. offsets[i + 1]` (end exclusive) of the
 * two flat arrays `skillIndexes` (index into `skills`) and `halfWeights` (4
 * required, 3 unknown, 2 preferred). `offsets` has `ids.length + 1` entries,
 * starts at 0 and ends at `skillIndexes.length`. Ads with no skills are included
 * (an empty slice).
 */
export const fieldPayloadSchema = z
  .object({
    v: z.literal(FIELD_PAYLOAD_VERSION),
    generatedAt: instantSchema,
    skills: z.array(skillSchema),
    ids: z.array(z.string()),
    titles: z.array(z.string()),
    companies: z.array(z.string()),
    sources: z.array(countSchema.max(SOURCES.length - 1)),
    workplaces: z.array(countSchema.max(WORKPLACES.length - 1)),
    regions: z.array(countSchema.max(31)),
    languageCodes: z.array(z.string().regex(/^[a-z]{2}$/)),
    languages: z.array(z.number().int().min(-1)),
    window: liveWindowSchema,
    offsets: z.array(countSchema),
    skillIndexes: z.array(countSchema),
    halfWeights: z.array(
      z.union([
        z.literal(HALF_WEIGHT.required),
        z.literal(HALF_WEIGHT.unknown),
        z.literal(HALF_WEIGHT.preferred),
      ]),
    ),
  })
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const n = p.ids.length;
    for (const key of [
      "titles",
      "companies",
      "sources",
      "workplaces",
      "regions",
      "languages",
    ] as const) {
      if (p[key].length !== n) fail(`${key} must have one entry per ad`);
    }
    if (p.languages.some((i) => i >= p.languageCodes.length)) fail("language index out of range");
    if (p.offsets.length !== n + 1) fail("offsets must have ids.length + 1 entries");
    if (p.offsets[0] !== 0) fail("offsets must start at 0");
    if (p.offsets.some((o, i) => i > 0 && o < (p.offsets[i - 1] ?? 0))) {
      fail("offsets must not decrease");
    }
    if (p.offsets.at(-1) !== p.skillIndexes.length) fail("offsets must end at skillIndexes.length");
    if (p.halfWeights.length !== p.skillIndexes.length) {
      fail("halfWeights and skillIndexes must have equal length");
    }
    if (p.skillIndexes.some((i) => i >= p.skills.length)) fail("skill index out of range");
  });
export type FieldPayload = z.infer<typeof fieldPayloadSchema>;
