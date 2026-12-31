import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { createSimulatorStore, simulatorActions } from "@/simulator";
import type { TrendsData } from "@/app/trends/data";
import { TrendsView } from "./view";

let address = "skills=go";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address),
}));

afterEach(() => {
  cleanup();
  address = "skills=go";
});

/** Hand-written input: today's history has no gap month, so the gap is made here. */
const data: TrendsData = {
  months: [
    { month: "2020-01", status: "ok", reason: null, total: 100 },
    { month: "2020-02", status: "ok", reason: null, total: 100 },
    { month: "2020-03", status: "gap", reason: "no Data/IT ads in the source", total: null },
    { month: "2020-04", status: "partial", reason: "sentences are missing", total: 100 },
    { month: "2020-05", status: "partial", reason: "sentences are missing", total: 100 },
  ],
  series: [{ slug: "go", name: "Go", ads: [10, 12, null, 4, 5] }],
  counts: { ok: 2, partial: 2, gap: 1, ads: 400 },
  live: { go: 0.11 },
  liveAds: 100,
  comparison: null,
  movers: [],
  lead: null,
  readOn: "2020-04-02",
  defaults: ["go"],
  historical: [],
};

/** The visitor's saved skills; null for someone who has only seen the example. */
const view = (input: TrendsData = data, saved: string[] | null = null) => {
  const store = createSimulatorStore();
  store.dispatch(simulatorActions.hydrate(saved ? { skills: saved, isExample: false } : null));
  return render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <TrendsView
          data={input}
          skills={[{ slug: "go", name: "Go", category: "languages", ads: 1 }]}
        />
      </QueryClientProvider>
    </Provider>,
  );
};

describe("a month without data", () => {
  it("is a hole in the line, not a zero", () => {
    address = "skills=go&min=1";
    const { container } = view();
    const paths = [...container.querySelectorAll('[data-line="go"] path')];
    expect(paths.map((p) => p.getAttribute("data-status"))).toEqual(["ok", "partial"]);
    // Five months, so their centres are at 10, 30, 50, 70 and 90: nothing is drawn at 50.
    const [complete, floor] = paths.map((p) => p.getAttribute("d")!);
    expect(complete!.match(/[ML][\d.]+/g)).toEqual(["M10", "L30"]);
    // The incomplete months are a floor from their first centre to their last. The rule: it is
    // joined to no complete line.
    expect(floor).toMatch(/^M70 [\d.]+H90$/);
  });

  it("is explained with its reason, in the list and in the readout", () => {
    address = "skills=go&all=1";
    view();
    expect(screen.getByTestId("gap-list").textContent).toBe(
      "No line for Mar 2020: no Data/IT ads in the source.",
    );
    const slider = screen.getByRole("slider");
    // Starts on the latest complete month.
    expect(slider.getAttribute("aria-valuetext")).toBe("Feb 2020, complete texts. Go 12.0%");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuetext")).toBe("Mar 2020, no data. Go no data");
    expect(screen.getByTestId("month-status").textContent).toContain(
      "no Data/IT ads in the source",
    );
    fireEvent.keyDown(slider, { key: "End" });
    expect(slider.getAttribute("aria-valuetext")).toBe(
      "May 2020, the archive is incomplete, shares are minimums. Go 5.0%",
    );
  });
});

describe("incomplete months", () => {
  const compared: TrendsData = {
    ...data,
    comparison: {
      before: { from: "2020-01", to: "2020-01", months: 1 },
      after: { from: "2020-02", to: "2020-02", months: 1 },
    },
  };

  it("are not in the comparison by period, which is shown first and says so", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const { container } = view(compared);
    // A column for each complete year, the latest complete months and today.
    expect([...container.querySelectorAll("[data-period]")].map((e) => e.textContent)).toEqual([
      "2020",
      "Feb–Feb2020",
      "Today",
    ]);
    expect(
      [...container.querySelectorAll("[data-skill-periods] td")].map((e) => e.textContent),
    ).toEqual(["10.0%", "12.0%", "11.0%"]);
    expect(screen.getByTestId("not-shown").textContent?.trim()).toBe(
      "archive incomplete for the months between",
    );
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(container.querySelectorAll("select")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "By month" }));
    expect(replace).toHaveBeenCalledWith(null, "", "/trends?data=sweden&view=month");
    replace.mockRestore();
  });

  it("take From and To only once a range is the visitor's to set", () => {
    address = "skills=go&all=1";
    const { container } = view();
    // Only months that can be plotted are offered: the range still runs to the history's end.
    expect([...container.querySelectorAll("select")].map((e) => e.value)).toEqual([
      "2020-01",
      "2020-02",
    ]);
  });

  it("have their bands at all months, which say so", () => {
    address = "skills=go&all=1";
    const { container } = view();
    expect(container.querySelectorAll('[data-band="partial"]')).toHaveLength(1);
    expect(container.querySelector("[data-band-label]")!.textContent).toContain(
      "Archiveincomplete,not plottedApr 2020–May 2020",
    );
    expect(screen.getByRole("switch", { name: "Show minimums" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("are drawn as minimums when the switch is on, which the address keeps", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    address = "skills=go&all=1";
    view();
    fireEvent.click(screen.getByRole("switch", { name: "Show minimums" }));
    expect(replace).toHaveBeenCalledWith(null, "", "/trends?data=sweden&min=1");
    replace.mockRestore();
    cleanup();
    address = "skills=go&min=1";
    const { container } = view();
    expect(container.querySelector('[data-line="go"] path[data-status="partial"]')).not.toBeNull();
    expect(screen.getByTestId("chart-key").textContent).toContain("At least, per year");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });
});

describe("the head of the page and the month shown", () => {
  const complete: TrendsData = {
    ...data,
    comparison: {
      before: { from: "2020-01", to: "2020-01", months: 1 },
      after: { from: "2020-02", to: "2020-02", months: 1 },
    },
    lead: { slug: "go", before: 0.1, middle: 0.11, today: 0.12, change: 0.02, multiple: 1.2 },
  };

  const moving: TrendsData = {
    ...complete,
    movers: [{ slug: "go", before: 0.1, middle: 0.11, today: 0.12, change: 0.02 }],
  };

  it("heads the page with the multiple and its rule, the proof under it", () => {
    address = "skills=go&all=1";
    view(moving);
    const lead = screen.getByTestId("lead");
    expect(lead.querySelector("h1")!.textContent).toBe("Go grew 1.2-fold in Swedish IT job ads");
    expect(lead.querySelector("p")!.textContent).toBe(
      "It is in 12.0% of open ads on Platsbanken today, up from 10.0% in Jan 2020 to Jan 2020.*",
    );
    expect(screen.getByTestId("lead-rule").textContent).toContain(
      "The largest multiple among skills in at least 1% of ads then",
    );
    expect(document.querySelector("#movers")!.textContent).not.toContain("Fastest growing");
    const own = document.querySelector('#movers [data-mover="go"]')!;
    expect([...own.querySelectorAll("[data-metric]")].map((e) => e.textContent)).toEqual([
      "10.0%",
      "11.0%",
      "12.0%",
      "+2.0",
    ]);
    expect(screen.getByTestId("month-counts").closest("header")).toBeNull();
  });

  it("names a skill that gained more points than the headline's", () => {
    view({
      ...moving,
      movers: [
        ...moving.movers,
        { slug: "rust", before: 0.3, middle: 0.3, today: 0.34, change: 0.04 },
      ],
    });
    expect(screen.getByTestId("lead-rule").textContent).toContain("rust gained more points: +4.0.");
  });

  it("shows no month until one is picked, and then as one of the history", () => {
    address = "skills=go&view=month";
    const { container } = view(complete);
    expect(screen.queryByTestId("month-status")).toBeNull();
    expect(container.querySelector("[data-cursor]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Read a month" }));
    expect(screen.getByTestId("month-role").textContent).toBe("A month of the history");
    expect(screen.getByRole("heading", { name: "Feb 2020" })).toBeTruthy();
    expect(container.querySelector("[data-cursor]")).not.toBeNull();
  });

  it("has one toggle in a row, pressed when its skill is in the chart", () => {
    view({
      ...complete,
      movers: [{ slug: "go", before: 0.1, middle: 0.11, today: 0.12, change: 0.02 }],
    });
    const replace = vi.spyOn(window.history, "replaceState");
    const toggle = screen.getByRole("button", { name: "In chart: Go" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(replace).toHaveBeenCalledWith(null, "", "/trends?data=sweden&skills=");
    replace.mockRestore();
  });
});

describe("a visitor with skills of their own", () => {
  const moving: TrendsData = {
    ...data,
    comparison: {
      before: { from: "2020-01", to: "2020-01", months: 1 },
      after: { from: "2020-02", to: "2020-02", months: 1 },
    },
    movers: [{ slug: "go", before: 0.1, middle: 0.11, today: 0.12, change: 0.02 }],
    defaults: [],
  };

  it("says what a toggle did, with the way to the chart", () => {
    address = "skills=";
    view(moving);
    expect(screen.queryByRole("link", { name: "View chart" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Add to chart: Go/ }));
    expect(screen.getByRole("link", { name: "View chart" }).getAttribute("href")).toBe("#chart");
    expect(screen.getByTestId("chart-notice").textContent).toBe("Go added. View chart");
  });

  it("starts from them, says so, marks them, and can go back to the default", () => {
    address = "";
    const replace = vi.spyOn(window.history, "replaceState");
    view(moving, ["go"]);
    expect(screen.getByTestId("whose").textContent).toBe("Your skills. Show the default");
    expect(screen.getByRole("button", { name: "Remove Go" })).toBeTruthy();
    expect(document.querySelector('[data-mover="go"]')!.textContent).toContain("in my skills: ");
    fireEvent.click(screen.getByRole("button", { name: "Show the default" }));
    expect(replace).toHaveBeenCalledWith(null, "", "/trends?data=sweden&skills=");
    replace.mockRestore();
  });

  it("is left to what the address names, with the way to their own", () => {
    address = "skills=";
    view(moving, ["go"]);
    expect(screen.queryByRole("button", { name: "Remove Go" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show yours" })).toBeTruthy();
  });

  it("is nobody, for someone who has only the example", () => {
    address = "";
    view(moving);
    expect(screen.getByTestId("whose").textContent).toBe("Share of each period’s ads.");
    expect(document.querySelector('[data-mover="go"]')!.textContent).not.toContain("in my skills");
  });
});
