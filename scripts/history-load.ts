import { loadTrends } from "../src/history/load";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const { months, rows } = await loadTrends(url);
console.log(`trends loaded: ${months} months, ${rows} skill rows`);
