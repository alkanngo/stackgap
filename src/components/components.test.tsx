import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chip } from "./chip";
import { DataTable } from "./data-table";
import { MatchBar } from "./match-bar";
import { Metric } from "./metric";
import { SkillCombobox, searchSkills, type SkillOption } from "./skill-combobox";
import { ErrorState, LoadingState } from "./states";

afterEach(cleanup);

const options: SkillOption[] = [
  { slug: "java", name: "Java", category: "languages", ads: 3 },
  { slug: "javascript", name: "JavaScript", category: "languages", ads: 9 },
  { slug: "django", name: "Django", category: "backend", ads: 5 },
  { slug: "cobol", name: "COBOL", category: "languages", ads: 0 },
];

describe("Metric", () => {
  it("carries its query id and raw value", () => {
    render(<Metric id="field.over" value={12345} />);
    const data = screen.getByText("12,345");
    expect(data.getAttribute("data-metric")).toBe("field.over");
    expect(data.getAttribute("data-value")).toBe("12345");
  });
});

describe("searchSkills", () => {
  it("puts name prefixes first, then busier skills, and skips owned or unused ones", () => {
    const slugs = (query: string, owned: string[] = []) =>
      searchSkills(options, query, new Set(owned)).map((o) => o.slug);
    expect(slugs("ja")).toEqual(["javascript", "java", "django"]);
    expect(slugs("ja", ["javascript"])).toEqual(["java", "django"]);
    expect(slugs("cobol")).toEqual([]);
  });

  it("offers a skill no live ad names when the caller has its history", () => {
    const found = searchSkills(options, "cobol", new Set(), ["cobol"]);
    expect(found.map((o) => o.slug)).toEqual(["cobol"]);
  });
});

describe("SkillCombobox", () => {
  const setup = () => {
    const onAdd = vi.fn();
    render(<SkillCombobox label="Add a skill" options={options} owned={new Set()} onAdd={onAdd} />);
    return { onAdd, input: screen.getByRole("combobox", { name: "Add a skill" }) };
  };

  it("is operated with the keyboard", () => {
    const { onAdd, input } = setup();
    expect(input.getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(input, { target: { value: "ja" } });
    expect(input.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const active = document.getElementById(input.getAttribute("aria-activedescendant")!)!;
    expect(active.textContent).toContain("Java3 ads");
    expect(active.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith("java");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape and says when nothing matches", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByRole("status").textContent).toBe("No skill matches");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("Chip", () => {
  it("tells its state with aria-pressed", () => {
    function Toggle() {
      const [on, setOn] = useState(false);
      return (
        <Chip pressed={on} onToggle={() => setOn(!on)}>
          React
        </Chip>
      );
    }
    render(<Toggle />);
    const chip = screen.getByRole("button", { name: "React" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("MatchBar", () => {
  it.each([
    [{ have: 7, total: 10, skillCount: 3 }, "70% match, over the 70% line"],
    [{ have: 9, total: 13, skillCount: 4 }, "69% match, short of the 70% line"],
    [{ have: 3, total: 3, skillCount: 1 }, "No score: fewer than 2 skills"],
  ])("names %o in words", (props, name) => {
    render(<MatchBar {...props} />);
    expect(screen.getByRole("img", { name })).toBeDefined();
  });
});

describe("DataTable and states", () => {
  it("has a caption and row and column headers", () => {
    render(
      <DataTable
        caption="Ads"
        rows={[{ k: "a", n: 1 }]}
        rowKey={(r) => r.k}
        columns={[
          { key: "k", header: "Match", cell: (r) => r.k },
          { key: "n", header: "Count", numeric: true, cell: (r) => r.n },
        ]}
      />,
    );
    expect(screen.getByRole("table", { name: "Ads" })).toBeDefined();
    expect(screen.getByRole("rowheader", { name: "a" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Count" })).toBeDefined();
  });

  it("announces errors as alerts and loading as status", () => {
    render(
      <>
        <ErrorState title="It failed" />
        <LoadingState label="Reading ads" />
      </>,
    );
    expect(screen.getByRole("alert").textContent).toContain("It failed");
    expect(screen.getByRole("status").textContent).toContain("Reading ads");
  });
});
