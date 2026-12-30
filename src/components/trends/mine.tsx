/**
 * The field's small orange dot before a skill of the visitor's, or of the example's while the
 * skills are still the example's. `words` says which, to the eye in the key and to a reader here.
 */
export function MineDot({ words }: { words: string }) {
  return (
    <span data-match data-mine className="mr-1.5 inline-block">
      <span aria-hidden="true" className="block size-2 rounded-full bg-over-dot" />
      <span className="sr-only">{words}: </span>
    </span>
  );
}

export function MineKey({ words }: { words: string }) {
  return (
    <span data-match data-mine-key className="flex items-center gap-1.5">
      <span aria-hidden="true" className="size-2 rounded-full bg-over-dot" /> {words}
    </span>
  );
}
