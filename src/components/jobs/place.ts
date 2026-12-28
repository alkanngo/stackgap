/**
 * The visitor's place in a job list. It is written down when an ad is opened, so that the
 * browser's back button and the ad's own back link return to the same filters and the same row,
 * also when the browser loaded a whole new document on the way.
 */
import { useEffect, useSyncExternalStore } from "react";

const KEY = "stackgap:jobs-place";

type Place = {
  /** The list's path and query. */
  list: string;
  /** The path of the ad that was opened from it. */
  job: string;
  id: string;
  /** Where the row stood in the window. */
  top: number;
  /** Set by a back link that has to navigate forwards to the list. */
  restore?: boolean;
};

/** The ad that a client navigation opened from a list in this document. */
let openedHere: string | null = null;

function readPlace(): Place | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Place | null;
  } catch {
    return null;
  }
}

function writePlace(place: Place) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Without storage the browser's own restoration is all there is.
  }
}

const here = () => location.pathname + location.search;

/** Called on the click that opens an ad from a list. */
export function rememberPlace(id: string, job: string, row: Element) {
  openedHere = job;
  writePlace({ list: here(), job, id, top: row.getBoundingClientRect().top });
  // Marks this history entry: a fresh visit to the same address starts at the top.
  window.history.replaceState({ ...window.history.state, jobsPlace: id }, "");
}

/** The list the current ad was opened from, when a full page load brought us here. */
function referringList(): string | null {
  if (!document.referrer) return null;
  const from = new URL(document.referrer);
  return from.origin === location.origin && from.pathname === "/jobs"
    ? from.pathname + from.search
    : null;
}

const listBehind = () => {
  const place = readPlace();
  return (place?.job === location.pathname ? place.list : referringList()) ?? "/jobs";
};

const never = () => () => {};

/** Where the ad's back link goes, and whether "back" in history is the same thing. */
export function useListBehind() {
  const href = useSyncExternalStore(never, listBehind, () => "/jobs");
  /** Returns true when the history entry behind this one is the list. */
  const leave = () => {
    const place = readPlace();
    const behind = openedHere === location.pathname || referringList() === listBehind();
    openedHere = null;
    if (!behind && place?.job === location.pathname) writePlace({ ...place, restore: true });
    return behind;
  };
  return { href, leave };
}

/** How long the row has to stand still before the place counts as found. */
const STILL_FRAMES = 10;
const MAX_FRAMES = 120;

/**
 * Puts the opened row back where it was. `rows` changes when rows arrive; `more` asks for the
 * next page and is left out when there is none or one is on its way.
 */
export function useRestorePlace(rows: unknown, more?: () => void) {
  useEffect(() => {
    const place = readPlace();
    if (!place || place.list !== here()) return;
    if (window.history.state?.jobsPlace !== place.id && !place.restore) return;

    const row = document.querySelector(`[data-job="${CSS.escape(place.id)}"]`);
    if (!row) {
      more?.();
      return;
    }

    let frame = 0;
    let frames = 0;
    let still = 0;
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const event of events) window.removeEventListener(event, finish);
    };
    function finish() {
      stop();
      writePlace({ ...place!, restore: false });
      window.history.replaceState({ ...window.history.state, jobsPlace: null }, "");
    }
    const step = () => {
      const off = row.getBoundingClientRect().top - place.top;
      // The browser restores its own offset at a time of its choosing, so watch for a while.
      if (Math.abs(off) > 1) {
        window.scrollBy({ top: off, behavior: "instant" });
        still = 0;
      } else still += 1;
      frames += 1;
      if (still < STILL_FRAMES && frames < MAX_FRAMES) frame = requestAnimationFrame(step);
      else finish();
    };
    for (const event of events) window.addEventListener(event, finish, { passive: true });
    frame = requestAnimationFrame(step);
    return stop;
  }, [rows, more]);
}
