import { loadHistory } from "../src/history/load";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const { months, rows, quarters } = await loadHistory(url);
console.log(
  `trends loaded: ${months} months, ${rows} skill rows; Hacker News: ${quarters} quarters`,
);
