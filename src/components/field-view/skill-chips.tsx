"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Chip } from "@/components/chip";

/** A phone shows every chip, on as many rows as they take. */
const phone = () => window.matchMedia("(max-width: 639px)").matches;

/** The rows of chips shown before one button says how many more: two only on a tablet. */
const rows = () =>
  window.matchMedia("(min-width: 640px) and (max-width: 1023px)").matches ? 2 : 1;

/** The skills counted as the visitor's, each one a button that takes it away. */
export function SkillChips({
  skills,
  nameOf,
  onRemove,
}: {
  skills: readonly string[];
  nameOf: (slug: string) => string;
  onRemove: (slug: string, at: number) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [all, setAll] = useState(false);
  const names = skills.map(nameOf).join();

  // a fixed number of rows is kept for the chips, so that taking a skill never moves what is under them
  useLayoutEffect(() => {
    const ul = list.current!;
    const fit = () => {
      const chips = [...ul.querySelectorAll<HTMLElement>("li[data-chip]")];
      const more = ul.querySelector<HTMLElement>("li[data-more]")!;
      // the newest is always in sight: the older ones are folded away from the newest but one
      const show = (n: number) => {
        chips.forEach((chip, i) => (chip.hidden = i >= n - 1 && i < chips.length - 1));
        more.hidden = n === chips.length;
        more.querySelector("data, span")!.textContent = `${chips.length - n}`;
      };
      show(chips.length);
      if (all || phone()) return;
      const tops = () =>
        new Set([...chips, more].filter((li) => !li.hidden).map((li) => li.offsetTop)).size;
      let n = chips.length;
      while (n > 1 && tops() > rows()) show(--n);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(ul);
    return () => observer.disconnect();
  }, [names, all]);

  return (
    <ul
      ref={list}
      aria-label="Skills counted as yours"
      data-all={all || undefined}
      className="chips"
    >
      {skills.map((slug, at) => (
        <li key={slug} data-chip>
          <Chip pressed onToggle={() => onRemove(slug, at)} label={`Remove ${nameOf(slug)}`}>
            {nameOf(slug)}
          </Chip>
        </li>
      ))}
      <li data-more hidden>
        <button type="button" onClick={() => setAll(true)} className="chips-more">
          +<span data-number-source="stack" /> more
        </button>
      </li>
    </ul>
  );
}
