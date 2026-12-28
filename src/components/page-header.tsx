/**
 * The head of every inner page: what the page is short of the line, one figure past it.
 * The figure stands on the line, as the counts on the field do.
 */
export const PAGE_TITLE = "wide text-xl font-extrabold break-words";

export function PageHeader({
  title,
  intro,
  figure,
  children,
}: {
  title: string;
  intro: React.ReactNode;
  figure: React.ReactNode;
  /** Under the introduction, still short of the line. */
  children?: React.ReactNode;
}) {
  return (
    <header className="split pt-8 pb-8 md:pt-12">
      <div className="short-side">
        <h1 className={PAGE_TITLE}>{title}</h1>
        <div className="mt-2 max-w-prose text-base text-ink-2">{intro}</div>
        {children}
      </div>
      <div className="over-side">{figure}</div>
    </header>
  );
}

export function Figure({
  value,
  children,
  tone = "ink",
}: {
  value: React.ReactNode;
  /** What the figure counts, and anything that qualifies it. */
  children: React.ReactNode;
  tone?: "ink" | "over";
}) {
  return (
    <div className={tone === "over" ? "text-over" : "text-ink"}>
      <p className="narrow text-xl font-bold md:text-display">{value}</p>
      <div className="mt-1 text-sm font-semibold sm:text-lg">{children}</div>
    </div>
  );
}
