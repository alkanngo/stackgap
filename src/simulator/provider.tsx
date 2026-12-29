"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Provider } from "react-redux";
import { browserStorage, connectPersistence, URL_PARAM } from "./persistence";
import { createSimulatorStore } from "./store";

function removeSkillsParam() {
  const url = new URL(window.location.href);
  url.searchParams.delete(URL_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

/**
 * Renders the example stack on the server and on the first client render, then restores the saved
 * one in an effect, so hydration never mismatches. Use `selectHydrated` to wait for it.
 */
export function SimulatorProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createSimulatorStore());

  useEffect(
    () =>
      connectPersistence(store, {
        storage: browserStorage(),
        // On /trends `?skills=` names the lines of the chart, not the visitor's own skills.
        search: window.location.pathname === "/trends" ? "" : window.location.search,
        onImported: removeSkillsParam,
      }),
    [store],
  );

  return <Provider store={store}>{children}</Provider>;
}
