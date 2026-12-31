/** The optional `region` parameter of the metrics of live ads (SPEC 11.3). */
import { regionSchema } from "../../contract";

/** Left out or Worldwide is every live ad: both bind null. */
export const liveRegion = regionSchema
  .nullish()
  .transform((v) => (v && v !== "worldwide" ? v : null));

/** Whether the row of `live_ads` under the alias `l` stands in the region bound to `$n`. */
export const inRegion = (n: number) => `($${n}::text is null or $${n}::text = any(l.regions))`;
