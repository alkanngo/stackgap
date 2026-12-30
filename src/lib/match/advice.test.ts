import { describe, expect, it } from "vitest";
import { noAdvice } from "./advice";

describe("the words for no advice", () => {
  it("name the one skill, so that ads that name others are not spoken of", () => {
    expect(noAdvice(["Kubeflow"])).toBe(
      "No ad that names Kubeflow is within two skills of a match. Add the others you know.",
    );
  });

  it("say your skills of several", () => {
    expect(noAdvice(["Kubeflow", "COBOL"])).toBe(
      "No ad that names your skills is within two skills of a match. Add the others you know.",
    );
  });

  it("speak to nobody on a report", () => {
    expect(noAdvice(["Kubeflow", "COBOL"], "report")).toBe(
      "No ad that names these skills is within two skills of a match.",
    );
  });
});
