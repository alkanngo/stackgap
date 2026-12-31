import { describe, expect, it } from "vitest";
import { noAdvice } from "./advice";
import { nextBestSkill, previewSkill, skillEffects, topNextSkills } from "./effects";
import { createFieldIndex, scoreAll } from "./field";
import { fieldOf } from "./fixtures";

describe("the words for no advice", () => {
  it("name the one skill, so that ads that name others are not spoken of", () => {
    expect(noAdvice(["Kubeflow"])).toBe(
      "No ad with four skills or more that names Kubeflow is within two skills of a match. Add the others you know.",
    );
  });

  it("say your skills of several", () => {
    expect(noAdvice(["Kubeflow", "COBOL"])).toBe(
      "No ad with four skills or more that names your skills is within two skills of a match. Add the others you know.",
    );
  });

  it("speak to nobody on a report", () => {
    expect(noAdvice(["Kubeflow", "COBOL"], "report")).toBe(
      "No ad with four skills or more that names these skills is within two skills of a match.",
    );
  });
});

describe("the ads that advice counts (SPEC 11.4)", () => {
  // x alone would take three ads of two or three skills over the line, c or y one ad naming four
  const index = createFieldIndex(
    fieldOf(
      ["a", "b", "c", "x", "y"],
      [
        [
          ["a", "required"],
          ["x", "required"],
        ],
        [
          ["a", "required"],
          ["x", "required"],
        ],
        [
          ["a", "required"],
          ["b", "required"],
          ["x", "required"],
        ],
        [
          ["a", "required"],
          ["b", "required"],
          ["y", "required"],
          ["c", "required"],
        ],
      ],
    ),
  );
  const mine = ["a", "b"];

  it("does not advise a skill that moves only ads naming two or three skills", () => {
    expect(topNextSkills(index, mine, 9).map((s) => [s.slug, s.adsMoved])).toEqual([
      ["c", 1],
      ["y", 1],
    ]);
    expect(nextBestSkill(index, mine)).toMatchObject({ slug: "c", adsMoved: 1, basis: "line" });
    expect(previewSkill(index, mine, "x")).toMatchObject({ adsMoved: 0, totalGain: 0 });
    expect(skillEffects(index, mine).get("x")).toEqual({ adsMoved: 0, totalGain: 0 });
  });

  it("still scores those ads, and they still cross once the skill is added", () => {
    expect(scoreAll(index, mine).counts.over).toBe(0);
    expect(scoreAll(index, [...mine, "x"]).counts.over).toBe(3);
  });
});
