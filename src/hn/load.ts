/** Puts the committed Hacker News aggregate into hn_quarters and hn_totals. */
import { readFile } from "node:fs/promises";
import type postgres from "postgres";
import { hnFileSchema, type HnFile } from "../contract";
import { HN_PATH } from "./aggregate";

export async function readHn(path = HN_PATH): Promise<HnFile> {
  return hnFileSchema.parse(JSON.parse(await readFile(path, "utf8")));
}

/** Replaces what is there, inside the caller's transaction. */
export async function writeHnRows(tx: postgres.TransactionSql, file: HnFile) {
  const totals = file.quarters.map(({ quarter, threads, ads }) => ({ quarter, threads, ads }));
  const rows = file.quarters.flatMap(({ quarter, skills }) =>
    Object.entries(skills).map(([skill_slug, ads]) => ({ quarter, skill_slug, ads })),
  );
  await tx`delete from hn_quarters`;
  await tx`delete from hn_totals`;
  for (let i = 0; i < totals.length; i += 1000) {
    await tx`insert into hn_totals ${tx(totals.slice(i, i + 1000))}`;
  }
  for (let i = 0; i < rows.length; i += 5000) {
    await tx`insert into hn_quarters ${tx(rows.slice(i, i + 5000))}`;
  }
  return { quarters: totals.length, hnRows: rows.length };
}
