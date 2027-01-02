"use client";

/**
 * The server can only score against the example stack. A visitor who has their
 * own must never read the example's matches as theirs: before first paint this
 * marks the page, and `data-match` content stays blank until their stack is read.
 */
import { useEffect, useRef } from "react";
import { STORAGE_KEY, selectHydrated, useAppSelector } from "@/simulator";

// "mine" and "empty" tell the front page that its large way in will be folded away; an edited
// example keeps it
const SCRIPT = `try{var v=localStorage.getItem(${JSON.stringify(STORAGE_KEY)}),q=/[?&]skills=/.test(location.search);if(v||q){var e=document.currentScript.parentElement,m="";e.setAttribute("data-own-stack","");try{var s=JSON.parse(v);m=q||s.skills.length&&!s.example?"mine":s.skills.length?"":"empty"}catch(x){m=q?"mine":""}e.setAttribute("data-own-stack",m)}}catch(e){}`;
const CSS =
  "[data-own-stack] [data-match]{visibility:hidden}" +
  // the field: the same before its stack is read, and its counts until they are worked out
  // these keep their places, so that nothing in sight moves when the visitor's own are read
  "[data-own-stack] .field-top>:is(.skills,.field-lede,.field-region){visibility:hidden}" +
  "[data-own-stack] main :is(.stage,.best){visibility:hidden}" +
  ':is([data-own-stack="mine"],[data-own-stack="empty"]) .cv-box{display:none}' +
  "[data-waiting] :is(.stage,.best){visibility:hidden}[data-waiting] .field-failed{visibility:visible}" +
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
