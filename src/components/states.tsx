/** Empty, error and loading states. Plain statements and one way forward. */

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="split">
      <div className="short-side py-10">
        <h2 className="wide text-xl font-bold">{title}</h2>
        {children && <div className="mt-2 max-w-prose text-ink-2">{children}</div>}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

export function ErrorState({ title, children, action }: Parameters<typeof EmptyState>[0]) {
  return (
    <div role="alert">
      <EmptyState title={title} action={action}>
        {children}
      </EmptyState>
    </div>
  );
}

/** Static placeholder rows: nothing pulses. */
export function LoadingState({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="split">
      <div className="short-side py-8">
        <p className="text-sm font-medium text-ink-2">{label}</p>
        <div aria-hidden="true" className="mt-4 space-y-3">
          {Array.from({ length: rows }, (_, i) => (
            <div
              key={i}
              className="h-3 bg-hairline"
              style={{ width: `${92 - ((i * 23) % 47)}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
