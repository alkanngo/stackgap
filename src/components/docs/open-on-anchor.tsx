"use client";

import { useEffect } from "react";

/** Opens the folded parts of the section that the address, or a link in the page, points to. */
export function OpenOnAnchor() {
  useEffect(() => {
    const open = (hash: string) => {
      const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (!target) return;
      for (const fold of target.querySelectorAll<HTMLDetailsElement>("details[data-fold]")) {
        fold.open = true;
      }
      const around = target.closest("details");
      if (around) around.open = true;
    };
    const onHash = () => open(window.location.hash);
    // a link to the address already there changes nothing, so it is heard as a click
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.('a[href^="#"]');
      if (link) open(link.getAttribute("href")!);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
