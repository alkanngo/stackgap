"use client";

/**
 * The server can only score against the example stack. A visitor who has their
 * own must never read the example's matches as theirs: before first paint this
 * marks the page, and `data-match` content stays blank until their stack is read.
 */
import { useEffect, useRef } from "react";
import { STORAGE_KEY, selectHydrated, useAppSelector } from "@/simulator";

const SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||/[?&]skills=/.test(location.search))document.currentScript.parentElement.setAttribute("data-own-stack","")}catch(e){}`;
const CSS =
  "[data-own-stack] [data-match]{visibility:hidden}" +
  "#main:has([data-empty])::before,#main:has([data-empty]) [data-order]{display:none}" +
  "@media (scripting:none){.needs-js{display:none!important}}";

export function OwnStackGuard({ children }: { children: React.ReactNode }) {
  const hydrated = useAppSelector(selectHydrated);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hydrated) box.current?.removeAttribute("data-own-stack");
  }, [hydrated]);
  return (
    // The script below changes this element before React sees it.
    <div ref={box} className="contents" suppressHydrationWarning>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {/* Runs from the server's HTML only; inert when React creates it on a later visit. */}
      <script
        type={typeof window === "undefined" ? undefined : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: SCRIPT }}
      />
      {children}
    </div>
  );
}
