// Made-up figures: unit test input only.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { report } from "../../../evaluation/cv/core";
import { CvAccuracy, cvQualitySchema, readCvQuality } from "./cv-accuracy";

afterEach(cleanup);

const labels = (labeller: string) => ({
  labeller,
  cvs: {
    "cv-01": [{ slug: "react", evidence: "React" }],
    "cv-02": [{ slug: "docker", evidence: "Docker" }],
  },
});

// What the scorer writes is what the page reads.
const quality = cvQualitySchema.parse(
  report({
    cvs: [
      { id: "cv-01", language: "sv", producer: "test" },
      { id: "cv-02", language: "en", producer: "test" },
    ],
    a: labels("a"),
    b: labels("b"),
    adjudication: { cvs: {} },
    predicted: new Map([
      ["cv-01", ["java"]],
      ["cv-02", ["docker"]],
    ]),
    extractorVersion: EXTRACTOR_VERSION,
    date: "2026-01-02",
  }),
);

it("says that nothing has been scored while the file is missing", async () => {
  expect(await readCvQuality(await mkdtemp(join(tmpdir(), "cv-quality-")))).toBeNull();
  const { container } = render(<CvAccuracy quality={null} />);
  expect(screen.getAllByText("Not measured yet")).toHaveLength(2);
  expect(container.textContent).toContain("invented CVs");
  expect(container.textContent).toContain("has not been scored yet");
});

it("states the figures, whose labels they are and what went wrong", () => {
  const { container } = render(<CvAccuracy quality={quality} />);
  const text = container.textContent;
  expect(text).toContain("There are 2, 1 in Swedish and 1 in English");
  expect(text).toContain("AI-labelled");
  expect(text).toContain(
    "written by AI with skill names spelled out as the skill list knows them, so a real CV will likely score lower.",
  );
  expect(text).toContain("the same kind of AI model and may share errors");
  expect(text).toContain("2 CVs are few");
  expect(text).toContain("They disagreed on 0 skills");
  expect(text).toContain("50.0%");
  expect(text).toContain("React (1 CV).");
  expect(text).toContain("Java (1 CV).");
  expect(text).not.toContain("older version");
});

it("gives the first score beside the new one, only where the figures moved", () => {
  const { precision, recall } = quality;
  const same = render(<CvAccuracy quality={{ ...quality, first: { precision, recall } }} />);
  expect(same.container.textContent).not.toContain("first score");
  cleanup();
  const moved = render(<CvAccuracy quality={{ ...quality, first: { precision: 1, recall } }} />);
  expect(moved.container.textContent).toContain(
    "changed after its first score, which was 100.0% precision and 50.0% recall; it is now 50.0% and 50.0%.",
  );
});
