/** Calendar quarters, `YYYY-Qn`. Pure; the page uses it in the browser. */
export const quarterOfMonth = (month: string): string =>
  `${month.slice(0, 4)}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`;

/** The last day of a quarter, `YYYY-MM-DD`. */
export function lastDayOf(quarter: string): string {
  const year = Number(quarter.slice(0, 4));
  const end = Number(quarter.slice(6)) * 3;
  return `${year}-${String(end).padStart(2, "0")}-${new Date(Date.UTC(year, end, 0)).getUTCDate()}`;
}

/** A quarter is unfinished when its last day was not over on the day the posts were read. */
export const isUnfinished = (quarter: string, readOn: string): boolean =>
  lastDayOf(quarter) >= readOn;
