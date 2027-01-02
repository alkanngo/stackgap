"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Skill } from "@/contract";
import { Metric } from "./metric";

export type SkillOption = Skill & { ads: number };

const MAX_SHOWN = 8;

/** Name starts-with first, then contains; more ads first inside each group. */
export function searchSkills(
  options: readonly SkillOption[],
  query: string,
  owned: ReadonlySet<string>,
  /** Slugs offered although no live ad names them. */
  also: readonly string[] = [],
): SkillOption[] {
  const extra = new Set(also);
  const q = query.trim().toLowerCase();
  return options
    .filter((o) => !owned.has(o.slug) && (o.ads > 0 || extra.has(o.slug)))
    .map((o) => {
      const name = o.name.toLowerCase();
      const rank = !q || name.startsWith(q) ? 0 : name.includes(q) || o.slug.includes(q) ? 1 : 2;
      return { o, rank };
    })
    .filter((r) => r.rank < 2)
    .sort((a, b) => a.rank - b.rank || b.o.ads - a.o.ads || a.o.slug.localeCompare(b.o.slug))
    .slice(0, MAX_SHOWN)
    .map((r) => r.o);
}

/** ARIA 1.2 combobox with a listbox popup: arrows, Enter, Escape. */
export function SkillCombobox({
  label,
  options,
  owned,
  onAdd,
  also,
  onTakeOver,
}: {
  label: string;
  options: readonly SkillOption[];
  owned: ReadonlySet<string>;
  onAdd: (slug: string) => void;
  also?: readonly string[];
  /** What was typed before the page came alive is being taken over. */
  onTakeOver?: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const found = useMemo(
    () => searchSkills(options, query, owned, also),
    [options, query, owned, also],
  );
  const current = Math.min(active, Math.max(0, found.length - 1));
  const list = useRef<HTMLUListElement>(null);
  // the list is wider than a narrow box: it is moved as far left as keeps it in the window
  useLayoutEffect(() => {
    const ul = list.current!;
    if (!open) return;
    ul.style.left = "0px";
    const spare = document.documentElement.clientWidth - 8 - ul.getBoundingClientRect().right;
    ul.style.left = `${Math.min(0, spare)}px`;
  }, [open, found]);
  const listId = `${id}-list`;

  // A visitor on a slow phone types before the page comes alive: React then keeps the words in the
  // box but heard none of them.
  useLayoutEffect(() => {
    const box = input.current!;
    if (!box.value) return;
    onTakeOver?.();
    setQuery(box.value);
    setOpen(document.activeElement === box);
    // once, when the box comes alive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (slug: string) => {
    onAdd(slug);
    setQuery("");
    setActive(0);
    setOpen(false);
    input.current?.focus();
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={open && found.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && found[current] ? `${id}-${found[current].slug}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={label}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((current + step + found.length) % Math.max(1, found.length));
          } else if (e.key === "Enter" && open && found[current]) {
            e.preventDefault();
            choose(found[current].slug);
          } else if (e.key === "Escape") {
            // first the list, then the words; only an Escape with neither left goes on, to close
            // a dialog the box may stand in
            const listed = open && found.length > 0;
            if (listed || query) e.preventDefault();
            if (!listed) setQuery("");
            setOpen(false);
          }
        }}
        className="min-h-12 w-full rounded-control border border-edge bg-raised px-3.5 text-base placeholder:text-ink-3"
      />
      <ul
        ref={list}
        id={listId}
        role="listbox"
        aria-label={label}
        hidden={!open || found.length === 0}
        className="absolute left-0 top-full z-30 mt-1 max-h-96 w-max max-w-[calc(100vw-1rem)] min-w-[max(100%,17.5rem)] overflow-y-auto rounded-control border border-ink bg-raised py-1 shadow-lg"
      >
        {found.map((o, i) => (
          <li
            key={o.slug}
            id={`${id}-${o.slug}`}
            role="option"
            aria-selected={i === current}
            // Keep focus in the input while picking. Not on pointerdown: WebKit then sends a tap no click.
            onMouseDown={(e) => e.preventDefault()}
            onPointerEnter={() => setActive(i)}
            onClick={() => choose(o.slug)}
            className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3.5 text-sm aria-selected:bg-ink aria-selected:text-surface"
          >
            <span className="min-w-0 truncate font-medium">{o.name}</span>
            <span className="narrow shrink-0 opacity-80">
              <Metric id="skill.ads" params={{ skill: o.slug }} value={o.ads} />{" "}
              {o.ads === 1 ? "ad" : "ads"}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {open ? (found.length === 0 ? "No skill matches" : `${found.length} skills listed`) : ""}
      </p>
      {open && found.length === 0 && (
        <p className="absolute inset-x-0 top-full z-30 mt-1 rounded-control border border-ink bg-raised px-3.5 py-3 text-sm">
          No skill matches “{query}”{also ? "" : " in the live ads"}.
        </p>
      )}
    </div>
  );
}
