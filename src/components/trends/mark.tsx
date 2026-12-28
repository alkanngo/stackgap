/** The marker shape of one line, in its colour. Shape and label carry identity, not colour. */
const SHAPES = [
  <circle key="0" cx="6" cy="6" r="4.5" />,
  <rect key="1" x="2" y="2" width="8" height="8" />,
  <path key="2" d="M6 .5L11.500 6L6 11.500L.5 6Z" />,
  <path key="3" d="M6 1L11.500 10.500H.5Z" />,
  <path key="4" d="M4.300 1h3.400v3.300H11v3.400H7.700V11H4.300V7.700H1V4.300h3.300Z" />,
  <circle key="5" cx="6" cy="6" r="3.600" fill="none" stroke="currentColor" strokeWidth="2.4" />,
];

export function Mark({ slot, size = 10 }: { slot: number; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      width={size}
      height={size}
      fill="currentColor"
      className="shrink-0"
      style={{ color: `var(--s${slot % SHAPES.length})` }}
    >
      {SHAPES[slot % SHAPES.length]}
    </svg>
  );
}
