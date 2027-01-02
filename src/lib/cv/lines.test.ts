import { describe, expect, test } from "vitest";
import { INTER_GLYPHS } from "./glyphs";
import { cleanText, COLUMN_BREAK, linesOfPage, type Item } from "./lines";

/** Ten-point text, each character five wide. */
const at = (str: string, x: number, y: number, width = str.length * 5): Item => ({
  str,
  x,
  y,
  width,
  size: 10,
});
/** One piece per character, `step` apart; a space is a wider step. */
const glyphs = (text: string, x: number, y: number, step: number): Item[] =>
  [...text].flatMap((c, i) => (c === " " ? [] : [at(c, x + i * step, y, 5)]));

describe("lines of a page", () => {
  test("joins what stands on one baseline, with a space where only the position has one", () => {
    expect(linesOfPage([at("and", 78, 100), at("Docker", 45, 100), at("Linux", 96, 100)])).toEqual([
      "Docker and Linux",
    ]);
    expect(linesOfPage([at("Type", 40, 100), at("Script", 60, 100.5)])).toEqual(["TypeScript"]);
  });

  test("puts the two sides of a wide gap on two lines", () => {
    expect(linesOfPage([at("Developer", 40, 100), at("2019", 400, 100)])).toEqual([
      "Developer",
      "2019",
    ]);
  });

  test("reads two columns one after the other, whatever order they were written in", () => {
    const page = ["Python", "Docker", "Terraform", "Linux"].flatMap((side, i) => [
      at(side, 50, 100 + 15 * i),
      at(`sentence number ${i} of the main text`, 200, 100 + 15 * i),
    ]);
    expect(linesOfPage(page)).toEqual([
      "Python",
      "Docker",
      "Terraform",
      "Linux",
      COLUMN_BREAK,
      ...[0, 1, 2, 3].map((i) => `sentence number ${i} of the main text`),
    ]);
  });

  test("cuts at a column's edge where the gap alone is too narrow to tell", () => {
    const page = [0, 1, 2, 3].flatMap((i) => [
      at(i === 2 ? "Infrastructure tooling" : "Git", 50, 100 + 15 * i),
      at("main column text goes on here", 170, 100 + 15 * i),
    ]);
    expect(linesOfPage(page).slice(0, 4)).toEqual(["Git", "Git", "Infrastructure tooling", "Git"]);
  });

  const rows = (pairs: readonly (readonly [string, string])[], top: number) =>
    pairs.flatMap(([label, value], i) => [
      at(label, 50, top + 15 * i),
      at(value, 200, top + 15 * i),
    ]);
  const skills = [
    ["Languages", "C#, TypeScript"],
    ["Frameworks", ".NET, React"],
    ["Databases", "MongoDB, Redis"],
    ["Cloud", "Azure, Docker"],
  ] as const;
  const wide = "a paragraph that runs across the whole width of the page, past the values";

  test.each([
    ["between paragraphs", [at(wide, 50, 70), ...rows(skills, 100), at(wide, 50, 180)]],
    ["before short hobbies", [...rows(skills, 100), at("Hobbies", 50, 180), at("Chess", 50, 195)]],
    ["alone on its page", rows(skills, 100)],
  ])("reads the rows of a table across, %s", (_, page) => {
    const lines = linesOfPage(page).filter(Boolean);
    expect(lines).not.toContain(COLUMN_BREAK);
    const first = lines.indexOf("Languages");
    expect(lines.slice(first, first + 4)).toEqual([
      "Languages",
      "C#, TypeScript",
      "Frameworks",
      ".NET, React",
    ]);
  });

  test("reads two columns down also when every baseline lines up", () => {
    const main = [
      "Experience",
      "Developer, Fictive Works, 2019 to 2024",
      "Built the payment services and ran them",
      "for three years with a small team of",
      "four people in two countries.",
      "Education",
      "Computer science",
    ];
    const side = ["Skills", "Python", "Docker", "Interests", "Chess"];
    const page = main.flatMap((text, i) => [
      at(text, 200, 100 + 15 * i),
      ...(side[i] ? [at(side[i], 50, 100 + 15 * i)] : []),
    ]);
    expect(linesOfPage(page)).toEqual([...side, COLUMN_BREAK, ...main]);
  });

  test("keeps a line across both columns above them", () => {
    const head = at("Kim Exempel, a heading that runs across the whole page", 50, 60);
    const page = [0, 1, 2].flatMap((i) => [
      at("Git", 50, 100 + 15 * i),
      at("main column text", 200, 100 + 15 * i),
    ]);
    expect(linesOfPage([...page, head])[0]).toBe(head.str);
  });

  test("keeps labels and dates beside their rows", () => {
    const page = [0, 1, 2].flatMap((job) => [
      at(`Label ${job}`, 50, 100 + 60 * job),
      at("first line of the entry", 200, 100 + 60 * job),
      at("second line of the entry", 200, 115 + 60 * job),
    ]);
    expect(linesOfPage(page).slice(0, 3)).toEqual([
      "Label 0",
      "first line of the entry",
      "second line of the entry",
    ]);
  });

  test("leaves an empty line where the text has a gap", () => {
    expect(linesOfPage([at("Skills", 50, 100), at("Experience", 50, 160)])).toEqual([
      "Skills",
      "",
      "Experience",
    ]);
  });

  test("joins letters that are spaced apart, as one piece or one per glyph", () => {
    expect(linesOfPage([at("J a v a S c r i p t", 40, 100, 100)])).toEqual(["JavaScript"]);
    expect(linesOfPage(glyphs("Java React", 40, 100, 9))).toEqual(["Java React"]);
  });

  test("keeps a bullet on its line", () => {
    expect(linesOfPage([at("•", 40, 100), at("Docker", 70, 100)])).toEqual(["• Docker"]);
  });
});

describe("cleaning", () => {
  test.each([
    ["Air\ufb02ow \uff23\uff0b\uff0b", "Airflow C++"],
    ["C\u266f, F\u266f, .NET", "C#, F#, .NET"],
    ["\u202aPython\u202c \u2067Docker\u2069", "Python Docker"],
    ["Kuber\u00adnetes", "Kubernetes"],
    ["Kuber\u00ad\nnetes", "Kubernetes"],
    ["develop-\nment of APIs", "development\nof APIs"],
    ["full-\nstack work", "full-stack\nwork"],
    ["front-\noch backend", "front-\noch backend"],
    ["Zero\u200bDivision™ x²", "ZeroDivision™ x²"],
  ])("%j becomes %j", (from, to) => {
    expect(cleanText(from)).toBe(to);
  });

  test.each([
    ["C\ue09d\ue09d and T\ue088SQL", "C++ and T-SQL"],
    ["\ue081AWS\ue082 2016\ue089\ue072\ue071", "(AWS) 2016–10"],
    ["5 \ue09f 7, a\ue087b\ue092 \ue083c\ue084", "5 × 7, a@b: [c]"],
    // An icon that no table knows parts the words beside it; a symbol font's bullet stays one.
    ["Python\uf095Docker", "Python Docker"],
    ["\uf0b7 Git", "• Git"],
  ])("reads the private-use code points of %j as %j", (from, to) => {
    expect(cleanText(from)).toBe(to);
  });

  test("every entry of the glyph table is one printable character", () => {
    expect(INTER_GLYPHS.size).toBeGreaterThan(200);
    for (const [from, to] of INTER_GLYPHS) {
      expect(from).toMatch(/^\p{Co}$/u);
      expect(to).toMatch(/^[\p{L}\p{N}\p{P}\p{S}]$/u);
      expect(to).not.toMatch(/\p{Co}/u);
    }
  });
});
