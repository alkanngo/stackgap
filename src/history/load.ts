/** Puts the committed aggregate into trend_months and trend_totals, replacing what is there. */
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { trendsFileSchema, type TrendsFile } from "../contract";
import { readHn, writeHnRows } from "../hn/load";
import { TRENDS_PATH } from "./aggregate";

export async function loadTrends(url: string, path = TRENDS_PATH) {
  const file = trendsFileSchema.parse(JSON.parse(await readFile(path, "utf8")));
  return writeTrendRows(url, file);
}

/** Both committed histories: the Swedish months and the Hacker News quarters. */
export async function loadHistory(url: string) {
  return { ...(await loadTrends(url)), ...(await loadHn(url)) };
}

export async function loadHn(url: string, path?: string) {
  const file = await readHn(path);
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    return await sql.begin((tx) => writeHnRows(tx, file));
  } finally {
    await sql.end();
  }
}

export async function writeTrendRows(url: string, file: TrendsFile) {
  const totals = file.months.map((m) => ({
    month: m.month,
    total_ads: m.totalAds,
    raw_ads: m.rawAds,
    status: m.status,
    reason: m.reason ?? null,
  }));
  // A gap has no usable counts, so it gets a status row and no skill rows.
  const rows = file.months
    .filter((m) => m.status !== "gap")
    .flatMap((m) =>
      Object.entries(m.skills).map(([skill_slug, ads]) => ({ month: m.month, skill_slug, ads })),
    );
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      await tx`delete from trend_months`;
      await tx`delete from trend_totals`;
      for (let i = 0; i < totals.length; i += 1000) {
        await tx`insert into trend_totals ${tx(totals.slice(i, i + 1000))}`;
      }
      for (let i = 0; i < rows.length; i += 5000) {
        await tx`insert into trend_months ${tx(rows.slice(i, i + 5000))}`;
      }
    });
  } finally {
    await sql.end();
  }
  return { months: totals.length, rows: rows.length };
}
