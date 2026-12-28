/** A digit that is not a count from the database: says where it comes from. */
export function Fixed({ source, children }: { source: string; children: React.ReactNode }) {
  return <span data-number-source={source}>{children}</span>;
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export const formatDay = (iso: string) => DATE.format(new Date(iso));
export const formatInstant = (iso: string) =>
  `${formatDay(iso)}, ${TIME.format(new Date(iso))} UTC`;
