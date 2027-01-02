"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Chip } from "@/components/chip";

/** Two rows of chips are shown; what would take a third waits behind "+n more". */
const ROWS = 2;
/** The example's are not the visitor's to read: on a phone they keep to one row. */
const PHONE = "(max-width: 639.98px)";

/** How high each list stood when it was last folded. */
const heights = new WeakMap<HTMLUListElement, number>();

/**
 * Measures with the list held at the height it had, so that no layout, not even one on the way, has
 * a page of another height: WebKit's scroll anchoring scrolls the page for such a passing change.
 */
function fold(list: HTMLUListElement, open: boolean, short: boolean) {
  list.style.height = `${heights.get(list) ?? list.getBoundingClientRect().height}px`;
  // the rows stand as they would in a list of its own height, not spread over the held one
  list.style.alignContent = "flex-start";
  hide(list, open, short);
  list.style.height = list.style.alignContent = "";
  heights.set(list, list.getBoundingClientRect().height);
}

function hide(list: HTMLUListElement, open: boolean, short: boolean) {
  const limit = short && window.matchMedia(PHONE).matches ? 1 : ROWS;
  list.removeAttribute("data-unfolded");
  const chips = [...list.querySelectorAll<HTMLLIElement>("li[data-chip]")];
  const more = list.querySelector<HTMLLIElement>("li[data-more]")!;
  for (const chip of chips) chip.hidden = false;
  more.hidden = true;
  if (open) return;
  // an open box for typing takes a row of its own, which is no row of chips
  const rows = () =>
    new Set(
      [...list.children].flatMap((li) =>
        (li as HTMLElement).hidden || li.querySelector("[data-open]")
          ? []
          : [Math.round(li.getBoundingClientRect().bottom / 8)],
      ),
    ).size;
  // the newest stays in sight: those before it give way
  let folded = 0;
  while (rows() > limit && folded < chips.length - 1) {
    more.hidden = false;
    chips[chips.length - 2 - folded++]!.hidden = true;
    more.querySelector("button")!.textContent = `+${folded} more`;
  }
}

/** The stack as removable chips. `last` adds one: it stands after the chips, on their last row. */
export function SkillChips({
  skills,
  nameOf,
  onRemove,
  last,
  short = false,
}: {
  skills: readonly string[];
  nameOf: (slug: string) => string;
  onRemove: (slug: string, at: number) => void;
  last: React.ReactNode;
  /** One row where the screen is a phone's. */
  short?: boolean;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  // only when what is measured has changed: the chips, how many rows, and below, the width, the
  // font and the box that adds one
  const key = skills.join();
  useLayoutEffect(() => fold(list.current!, open, short), [key, open, short]);
  useLayoutEffect(() => {
    let width = list.current!.clientWidth;
    const observer = new ResizeObserver(() => {
      if (list.current!.clientWidth === width) return;
      width = list.current!.clientWidth;
      fold(list.current!, open, short);
    });
    observer.observe(list.current!);
    // what adds one opens and closes on its own: the rows are others then
    const opened = new MutationObserver(() => fold(list.current!, open, short));
    opened.observe(list.current!, { subtree: true, attributeFilter: ["data-open"] });
    const fonts = () => fold(list.current!, open, short);
    document.fonts.addEventListener("loadingdone", fonts);
    return () => {
      observer.disconnect();
      opened.disconnect();
      document.fonts.removeEventListener("loadingdone", fonts);
    };
  }, [open, short]);
  return (
    <ul
      ref={list}
      aria-label="Skills counted as yours"
      className="chips"
      // until they are folded here, CSS keeps a phone's short list to its one row
      data-unfolded={short || undefined}
      suppressHydrationWarning
    >
      {skills.map((slug, at) => (
        <li key={slug} data-chip>
          <Chip pressed onToggle={() => onRemove(slug, at)} label={`Remove ${nameOf(slug)}`}>
            {nameOf(slug)}
          </Chip>
        </li>
      ))}
      <li data-more hidden>
        <button type="button" className="chips-more" onClick={() => setOpen(true)} />
      </li>
      <li className="chip-add">{last}</li>
    </ul>
  );
}
