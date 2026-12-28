"use client";

/**
 * The server can only score against the example stack. A visitor who has their
 * own must never read the example's matches as theirs: before first paint this
 * marks the page, and `data-match` content stays blank until their stack is read.
 */
import { useEffect } from "react";
import { STORAGE_KEY, selectHydrated, useAppSelector } from "@/simulator";

const SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||/[?&]skills=/.test(location.search))document.documentElement.dataset.ownStack=""}catch(e){}`;
const CSS =
  "html[data-own-stack] [data-match]{visibility:hidden}" +
  "@media (scripting:none){.needs-js{display:none!important}}";

export function OwnStackGuard() {
  const hydrated = useAppSelector(selectHydrated);
  useEffect(() => {
    if (hydrated) delete document.documentElement.dataset.ownStack;
  }, [hydrated]);
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
