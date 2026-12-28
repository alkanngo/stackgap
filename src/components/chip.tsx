/**
 * A toggle chip. State is told by fill, a mark and `aria-pressed`, never by
 * colour alone.
 */
export function Chip({
  pressed,
  onToggle,
  children,
  label,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onToggle}
      className="group inline-flex min-h-11 items-center gap-1.5 rounded-control border border-edge px-2.5 text-sm font-medium text-ink-2 transition-colors duration-(--duration-quick) hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-raised aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:hover:bg-surface sm:gap-2 sm:px-3"
    >
      <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0">
        <path
          d={pressed ? "M2.5 2.5l7 7m0-7l-7 7" : "M6 1.5v9M1.5 6h9"}
          stroke="currentColor"
          strokeWidth="1.6"
          fill="none"
        />
      </svg>
      {children}
    </button>
  );
}
