/** Hand-written ads: unit test input only. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SimulatorProvider, STORAGE_KEY } from "@/simulator";
import { EXAMPLE_SKILLS } from "@/simulator/slice";
import { JobDetail, type JobDetailData } from "./job-detail";
import { JobRowItem } from "./job-row";
import { MatchFigure } from "./match-line";
import { copiesIn, fullPlace, matchOf, placeOf, quotedFrom } from "./model";
import { activeFilters, dependsOnSkills, NO_FILTERS, parseParams, toSearch } from "./params";
import { RowBar } from "./row-bar";
import { inBarOrder } from "./skill-bar";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import { openingsOf, type JobRow } from "./model";
import { SaveButton } from "./save-button";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const skill = (slug: string, name: string) => ({
  slug,
  name,
  requirement: "required" as const,
  snippet: `We use ${name}.`,
});

const job: JobDetailData = {
  id: "greenhouse:1",
  source: "greenhouse",
  title: "Developer",
  company: "Example",
  locations: [
    {
      city: "Madrid",
      region: null,
      country: "ES",
      area: "europe",
      url: "https://example.com/1",
    },
  ],
  workplace: "remote",
  url: "https://example.com/1",
  language: "en",
  publishedAt: "2026-12-01T00:00:00Z",
  firstSeenAt: "2026-12-02T00:00:00Z",
  lastSeenAt: "2026-12-20T00:00:00Z",
  closedAt: null,
  skills: [skill("python", "Python"), skill("go", "Go")],
};

function page(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <SimulatorProvider>{children}</SimulatorProvider>
    </QueryClientProvider>,
  );
}

describe("filters in the address", () => {
  it("survives a round trip and leaves defaults out", () => {
    const search = "?q=data&source=ashby&asks=go,react&min=70&over=1&sort=newest";
    expect(toSearch(parseParams(new URLSearchParams(search)))).toBe(search);
    expect(toSearch(NO_FILTERS)).toBe("");
  });

  it("ignores what it does not know, and reads repeated form fields", () => {
    const raw = { source: "linkedin", min: "700", country: "Spain", asks: ["go", "nope", "react"] };
    expect(parseParams(raw)).toEqual({ ...NO_FILTERS, asks: ["go", "react"] });
  });

  it("counts filters and knows when the list depends on the skills", () => {
    const params = parseParams({ q: "x", asks: "go", sort: "newest" });
    expect(activeFilters(params)).toBe(2);
    expect(dependsOnSkills(params)).toBe(false);
    expect(dependsOnSkills({ ...params, over: true })).toBe(true);
  });
});

describe("match and place", () => {
  it("rounds down, and does not score one skill", () => {
    const three = [skill("react", "React"), skill("go", "Go"), skill("sql", "SQL")];
    expect(matchOf(three, new Set(["react", "go"]))).toMatchObject({ percent: 66, over: false });
    expect(matchOf(three.slice(0, 1), new Set(["react"])).percent).toBeNull();
  });

  it("leaves out what is unknown", () => {
    expect(placeOf(job)).toBe("Madrid, Spain · Remote");
    expect(placeOf({ locations: [], workplace: "unknown" })).toBe("Location not stated");
  });

  it("names two places and counts the rest, those of the chosen region first", () => {
    const at = (city: string, country: string, area: "europe" | "north-america") => ({
      city,
      region: null,
      country,
      area,
      url: "https://example.com/1",
    });
    const locations = [
      at("Toronto", "CA", "north-america"),
      at("Berlin", "DE", "europe"),
      at("London", "GB", "europe"),
      at("Boston", "US", "north-america"),
      at("Austin", "US", "north-america"),
    ];
    const many = { locations, workplace: "unknown" as const };
    expect(placeOf(many)).toBe("Toronto, Berlin +3 more");
    expect(placeOf(many, "europe")).toBe("Berlin, London +3 more");
    expect(placeOf({ ...many, locations: locations.slice(1, 3) })).toBe("Berlin, London");
  });

  it("says in words which side of the line a row is on", () => {
    const { container } = render(
      <MatchFigure id="greenhouse:1" mine={new Set(["go"])} skills={job.skills} />,
    );
    expect(container.querySelector("[data-figure]")?.textContent).toBe(
      "50% match, below the 70% line, 1 of 2 skills",
    );
  });

  it("gives a full match the same figure and bar as any row", () => {
    const mine = new Set(["go", "python"]);
    const { container } = render(
      <>
        <MatchFigure id="greenhouse:1" mine={mine} skills={job.skills} />
        <RowBar mine={mine} skills={job.skills} />
      </>,
    );
    expect(container.querySelector("[data-figure]")?.textContent).toBe(
      "100% match, you match this ad, 2 of 2 skills",
    );
    expect(container.querySelector("[data-figure] > :first-child")?.tagName).toBe("DATA");
    expect(container.querySelectorAll("[data-bar] [data-block=held]")).toHaveLength(2);
  });

  it("shows what a figure rests on: one block per skill, filled when held", () => {
    const { container } = render(
      <>
        <MatchFigure id="greenhouse:1" mine={new Set(["go"])} skills={job.skills} />
        <RowBar mine={new Set(["go"])} skills={job.skills} />
      </>,
    );
    expect(container.textContent).toContain("1 of 2 skills");
    const blocks = [...container.querySelectorAll("[data-block]")];
    expect(blocks.map((b) => b.getAttribute("data-block"))).toEqual(["held", "missing"]);
    // no names in the bar: they stand as text beside it
    expect(blocks.map((b) => b.textContent)).toEqual(["", ""]);
  });
});

describe("repeated ads", () => {
  it("marks the later ads of one employer, title and skills, and no other", () => {
    const list = [
      job,
      { ...job, id: "b" },
      { ...job, id: "c", title: "Tester" },
      { ...job, id: "d", skills: job.skills.slice(1) },
      { ...job, id: "e", company: "Other" },
      { ...job, id: "f", skills: [...job.skills].reverse() },
    ];
    expect([...copiesIn(list)]).toEqual(["b", "f"]);
  });
});

describe("job page", () => {
  it("says that a removed Platsbanken ad is gone, and keeps it", () => {
    const closed = { ...job, source: "platsbanken" as const, closedAt: "2026-12-21T00:00:00Z" };
    page(<JobDetail job={closed} saved={[]} skills={[]} />);
    expect(screen.getByRole("note").textContent).toBe(
      "This ad has been removed from Platsbanken. It was last seen there on 20 Dec 2026.",
    );
    expect(screen.getByText("We use Go.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Read the original ?ad/ })).toBeTruthy();
  });

  it("shows nothing of a company board's removed ad but its title and company", () => {
    // Even if more than that were handed to it.
    const closed = { ...job, closedAt: "2026-12-21T00:00:00Z" };
    const { container } = page(<JobDetail job={closed} saved={[]} skills={[]} />);
    expect(screen.getByRole("note").textContent).toBe(
      "The employer has removed this ad from Greenhouse. It was last seen there on 20 Dec 2026. What it said is no longer shown here.",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Developer");
    expect(screen.getByText("Example")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /original/i })).toBeNull();
    for (const gone of [/We use/, /Python/, /Madrid/, /No score/, /%/, /What it asks for/]) {
      expect(container.textContent).not.toMatch(gone);
    }
  });

  it("keeps a removed board ad's saved row marked, with no score", () => {
    const row = { ...job, closedAt: "2026-12-21T00:00:00Z", skills: [], locations: [], url: "" };
    const { container } = page(
      <ol>
        <JobRowItem job={row} mine={new Set(["python"])} saved={[row]} />
      </ol>,
    );
    expect(container.textContent).toContain("Removed ad");
    expect(container.textContent).not.toMatch(/No score|fewer than|Asks for|Place not stated|%/);
  });

  it("takes an ad over the line when a missing skill is added, and back", async () => {
    // A stack of the test's own: the example stack changes with the data.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, skills: ["python"] }));
    page(<JobDetail job={job} saved={[]} skills={[]} />);
    expect(
      screen.getByText("Below the", { exact: false, selector: "[data-score] span span" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I have this: Go" }));
    await screen.findByText("You match");
    fireEvent.click(screen.getByRole("button", { name: "Undo skill change" }));
    await screen.findByText("Below the", { exact: false, selector: "[data-score] span span" });
  });

  it("lists the skills in the bar's order, held first, and focus follows a change", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, skills: ["python"] }));
    const { container } = page(<JobDetail job={job} saved={[]} skills={[]} />);
    const names = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(names()).toEqual(["Python", "Go"]);
    const list = screen.getByRole("region", { name: "What it asks for" });
    const rows = [...list.querySelectorAll("[data-skill-row]")];
    expect(rows.map((r) => r.getAttribute("data-skill-row"))).toEqual(["held", "missing"]);
    // only a nice to have is named as such; every row has its weight and its quote
    for (const row of rows) {
      expect(row.textContent).toMatch(/weight (2|1\.5|1)/);
      expect(row.querySelector("blockquote")!.textContent).not.toBe("");
    }
    expect(container.textContent).not.toMatch(/Required|Preferred|Named, not marked/);
    const python = within(list).getByRole("button", { name: "I don't have this: Python" });
    expect(python.textContent).toBe("I don't have this");

    const go = screen.getByRole("button", { name: "I have this: Go" });
    go.focus();
    fireEvent.click(go);
    const remove = screen.getByRole("button", { name: "I don't have this: Go" });
    expect(document.activeElement).toBe(remove);
    fireEvent.click(remove);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "I have this: Go" }));
  });

  it("says in which language the evidence is quoted, and does not guess", () => {
    page(<JobDetail job={job} saved={[]} skills={[]} />);
    expect(screen.getByText("Quoted from the ad, in English")).toBeTruthy();
    expect(quotedFrom("sv")).toBe("Quoted from the ad, in Swedish");
    expect(quotedFrom(null)).toBe("Quoted from the ad");
    expect(quotedFrom("not a code")).toBe("Quoted from the ad");
  });

  it("draws one bar, its segments as wide as their weights, with no legend of its own", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, skills: ["go"] }));
    const { container } = page(<JobDetail job={job} saved={[]} skills={[]} />);
    const bar = container.querySelector("[data-bar]")!;
    const blocks = [...bar.querySelectorAll<HTMLElement>("[data-block]")];
    expect(blocks.map((b) => b.dataset.block)).toEqual(
      inBarOrder(job.skills, new Set(["go"])).map((s) => (s.slug === "go" ? "held" : "missing")),
    );
    expect(blocks.map((b) => b.textContent).join("")).toBe("");
    expect(container.querySelector("[data-legend]")).toBeNull();
  });

  it("says whose skills these are, and offers the visitor to start with their own", () => {
    page(<JobDetail job={job} saved={[]} skills={[]} />);
    const names = [...EXAMPLE_SKILLS].sort().map((slug) => SKILLS_BY_SLUG.get(slug)!.name);
    // Those a phone only counts are still read out.
    expect(screen.getByText(/^Example stack:/).textContent).toContain(`${names.join(", ")} +`);
    fireEvent.click(screen.getByRole("button", { name: "Start with mine" }));
    expect(push).toHaveBeenCalledWith("/");
    // meanwhile this page says no verdict on nobody
    expect(screen.getByText("Add your skills to see your match")).toBeTruthy();
    expect(screen.queryByText(/^Your skills:/)).toBeNull();
  });

  it("links the original ad without handing it a window", () => {
    page(<JobDetail job={job} saved={[]} skills={[]} />);
    const link = screen.getByRole("link", {
      name: /^Read the original ?ad ?on Greenhouse, opens in a new tab$/,
    });
    expect(link.getAttribute("href")).toBe(job.url);
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});

describe("saving", () => {
  it("shows the save at once and takes it back when the server says no", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    page(<SaveButton job={job} initial={[]} />);
    const button = screen.getByRole("button", { name: "Save: Developer, Example" });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    answer(new Response("{}", { status: 500 }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Not saved. The server did not answer. Try again.");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("one row, several openings", () => {
  const job = (id: string, title: string, skill = "go"): JobRow => ({
    id,
    source: "greenhouse",
    title,
    company: "Acme",
    locations: [],
    language: "en",
    workplace: "unknown",
    url: "https://example.com",
    publishedAt: null,
    closedAt: null,
    skills: [{ slug: skill, name: skill, requirement: "required" }],
  });

  it("joins neighbours that are the same job, and keeps every ad", () => {
    const jobs = [job("a", "Dev"), job("b", "Dev"), job("c", "Dev", "python"), job("d", "Dev")];
    const rows = openingsOf(jobs);
    expect(rows.map((ads) => ads.map((ad) => ad.id))).toEqual([["a", "b"], ["c"], ["d"]]);
    // one further down is marked instead
    expect([...copiesIn(rows.map((ads) => ads[0]!))]).toEqual(["d"]);
  });
});

describe("a city state", () => {
  it("is named once", () => {
    const place = { city: "Singapore", region: "Singapore", country: "SG", area: "asia-pacific" };
    expect(fullPlace(place as Parameters<typeof fullPlace>[0])).toBe("Singapore");
  });
});
