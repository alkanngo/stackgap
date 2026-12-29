import { PAGE_TITLE } from "@/components/page-header";

/**
 * The frame of a document page. These pages place nothing by match, so the page's rule is off
 * (`main[data-own-line]`): from `lg` up headings stand in a rail and content takes the rest.
 * Only a `ruled` section, which explains the match, draws the line.
 */

export type Contents = readonly { id: string; title: string }[];

const RAIL = "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-12";
const BODY = "space-y-4 [&>p]:max-w-prose";

export function DocHeader({
  title,
  children,
  contents,
}: {
  title: string;
  children: React.ReactNode;
  /** Left out when the page puts something else first and its contents after that. */
  contents?: Contents;
}) {
  return (
    <header className={`pt-8 pb-8 md:pt-12 ${RAIL}`}>
      <h1 className={PAGE_TITLE}>{title}</h1>
      <div className="min-w-0">
        <div className="mt-2 max-w-prose text-base text-ink-2 lg:mt-0">{children}</div>
        {contents && <ContentsNav contents={contents} />}
      </div>
    </header>
  );
}

function ContentsNav({ contents }: { contents: Contents }) {
  return (
    <nav aria-label="On this page" className="mt-3">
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
  );
}

/** The contents on their own, in the content column. */
export function DocContents({ contents }: { contents: Contents }) {
  return (
    <div className={`pb-4 ${RAIL}`}>
      <div className="min-w-0 lg:col-start-2">
        <ContentsNav contents={contents} />
      </div>
    </div>
  );
}

export function DocSection({
  id,
  title,
  note,
  wide,
  after,
  ruled = false,
  children,
}: {
  id: string;
  title: string;
  /** Beside the text where there is room, under it otherwise. */
  note?: React.ReactNode;
  /** Takes the whole content column. */
  wide?: React.ReactNode;
  /** More text, under the wide part. */
  after?: React.ReactNode;
  /** The line runs through the section: text stays short of it, `wide` crosses it. */
  ruled?: boolean;
  children?: React.ReactNode;
}) {
  const heading = (
    <h2
      id={`${id}-title`}
      className={`wide text-xl font-bold ${ruled ? "" : "lg:sticky lg:top-4 lg:self-start"}`}
    >
      {title}
    </h2>
  );
  const content = (
    <div className={`mt-4 min-w-0 space-y-6 ${ruled ? "" : "lg:mt-0"}`}>
      {(children || note) && (
        <div className={note ? "xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-x-10" : ""}>
          <div className={`${BODY} ${ruled ? "md:w-[70%] md:pr-6" : ""}`}>{children}</div>
          {note && (
            <aside
              aria-label={`Note on ${title.toLowerCase()}`}
              className="mt-6 text-sm text-ink-3 xl:mt-0"
            >
              {note}
            </aside>
          )}
        </div>
      )}
      {wide}
      {after && <div className={BODY}>{after}</div>}
    </div>
  );
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`scroll-mt-4 border-t border-hairline py-10 ${ruled ? "ruled" : RAIL}`}
    >
      {heading}
      {content}
    </section>
  );
}

/** Ruled rows of term, figure or phrase, and explanation. */
export function Ledger({
  children,
  testId,
  columns = false,
}: {
  children: React.ReactNode;
  testId?: string;
  /** Short rows run in two columns where there is room. */
  columns?: boolean;
}) {
  return (
    <dl
      data-testid={testId}
      className={`border-t border-ink ${columns ? "lg:grid lg:grid-cols-2 lg:gap-x-12" : ""}`}
    >
      {children}
    </dl>
  );
}

export function Entry({
  term,
  value,
  words = false,
  compact = false,
  children,
}: {
  term: React.ReactNode;
  value?: React.ReactNode;
  /** The value is a phrase, not a figure, and is set smaller. */
  words?: boolean;
  /** For two-column ledgers: the value ends the term's row at every width. */
  compact?: boolean;
  children?: React.ReactNode;
}) {
  // A phrase without a value is a titled note: the title gets the room of both.
  const titled = words && value === undefined;
  const columns = compact
    ? ""
    : titled
      ? "md:grid-cols-[18rem_minmax(0,1fr)]"
      : words
        ? "md:grid-cols-[12rem_10rem_minmax(0,1fr)]"
        : "md:grid-cols-[12rem_7rem_minmax(0,1fr)]";
  const text = compact
    ? "col-span-2"
    : `col-span-2 md:col-span-1 md:row-start-1 ${titled ? "md:col-start-2" : "md:col-start-3"}`;
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-4 border-b border-hairline py-3 md:gap-x-6 ${columns}`}
    >
      <dt className={`font-semibold ${titled ? "col-span-2 md:col-span-1" : ""}`}>{term}</dt>
      {value !== undefined && (
        <dd
          className={`wrap-break-word ${words ? "col-span-2 text-sm font-semibold" : "wide text-lg font-bold"} ${compact ? "text-right" : "md:col-span-1 md:col-start-2 md:row-start-1"}`}
        >
          {value}
        </dd>
      )}
      {children && <dd className={`max-w-prose text-ink-2 ${text}`}>{children}</dd>}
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
