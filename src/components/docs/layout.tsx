/**
 * The frame of a document page. From `md` up, text stays short of the line and notes sit past it.
 * Below that, text needs the full width: each section then covers the line, which stays visible
 * in the page heading and wherever a figure is drawn against it.
 */

export type Contents = readonly { id: string; title: string }[];

const SHORT = "min-w-0 md:pr-6";
const OVER = "min-w-0 md:pl-6";
const ROW = "md:grid md:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]";
const BODY = "mt-4 space-y-4 [&>p]:max-w-prose";

export function DocHeader({
  title,
  children,
  aside,
  contents,
}: {
  title: string;
  children: React.ReactNode;
  /** A short fact about the whole page, past the line. */
  aside?: React.ReactNode;
  contents: Contents;
}) {
  return (
    <header className="split">
      <div className="short-side py-8 md:pt-12">
        <h1 className="wide text-display font-extrabold max-md:text-xl">{title}</h1>
        <div className="mt-4 max-w-prose text-base text-ink-2 md:text-lg">{children}</div>
        <nav aria-label="On this page" className="mt-5">
          <ul className="flex flex-wrap gap-x-5">
            {contents.map((c) => (
              <li key={c.id}>
                <a
                  href={`#${c.id}`}
                  className="flex min-h-11 min-w-11 items-center text-sm font-medium underline decoration-edge underline-offset-4 hover:decoration-ink"
                >
                  {c.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="over-side py-8 text-sm text-ink-3 md:pt-12">{aside}</div>
    </header>
  );
}

export function DocSection({
  id,
  title,
  note,
  wide,
  after,
  children,
}: {
  id: string;
  title: string;
  /** Sits past the line from `md` up, under the text below that. */
  note?: React.ReactNode;
  /** Drawn across the full width, so that its 70 % is the line. */
  wide?: React.ReactNode;
  /** More text short of the line, under the full-width part. */
  after?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-4 border-t border-hairline py-10 max-md:bg-surface"
    >
      <div className={ROW}>
        <div className={SHORT}>
          <h2 id={`${id}-title`} className="wide text-xl font-bold">
            {title}
          </h2>
          {children && <div className={BODY}>{children}</div>}
        </div>
        {note && (
          <aside aria-label={`Note on ${title.toLowerCase()}`} className={`${OVER} mt-6 md:mt-0`}>
            <div className="text-sm text-ink-3 md:pt-14">{note}</div>
          </aside>
        )}
      </div>
      {wide && <div className="mt-6">{wide}</div>}
      {after && (
        <div className={ROW}>
          <div className={SHORT}>
            <div className={BODY}>{after}</div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Rows that run across the line: what it is short of it, the figure past it. */
export function Ledger({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <dl data-testid={testId} className="border-t border-ink">
      {children}
    </dl>
  );
}

export function Entry({
  term,
  value,
  children,
}: {
  term: React.ReactNode;
  value?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="split grid-rows-[auto_1fr] border-b border-hairline">
      <dt className="short-side col-start-1 pt-3 font-semibold">{term}</dt>
      <dd className="short-side col-start-1 pb-3">
        {children && <div className="max-w-prose text-ink-2">{children}</div>}
      </dd>
      {/* Below `md` the section covers the page's line, so the row draws its own piece. */}
      <dd className="over-side col-start-2 row-span-2 row-start-1 py-3 max-md:border-l-[1.5px] max-md:border-ink">
        <div className="wide text-lg font-bold wrap-break-word md:text-xl">{value}</div>
      </dd>
    </div>
  );
}

/** A second-level block inside a section. */
export function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-8">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-2">{children}</div>
    </div>
  );
}

export function Code({ label, children }: { label: string; children: string }) {
  return (
    <pre
      tabIndex={0}
      role="region"
      aria-label={label}
      className="max-h-96 overflow-auto rounded-control border border-hairline bg-raised p-3 font-mono text-xs"
    >
      <code>{children}</code>
    </pre>
  );
}

export function Disclosure({
  summary,
  children,
}: {
  summary: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-b border-hairline">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 wrap-break-word">{summary}</span>
        <span aria-hidden="true" className="text-lg text-ink-3 group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="space-y-3 pb-4">{children}</div>
    </details>
  );
}
