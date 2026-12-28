import { describe, expect, test } from "vitest";
import { fingerprint, repostFinder, similarity } from "./reposts";

// Hand-written test sentences.
const text = Array.from(
  { length: 30 },
  (_, i) => `Sentence ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${i < 26 ? "" : "z"} about the role.`,
).join(" ");

const ad = (over: Partial<{ month: string; employer: string; skills: string[]; text: string }>) => {
  const { text: body = text, ...rest } = over;
  return {
    month: "2022-12",
    employer: "Test AB",
    skills: ["python"],
    ...rest,
    print: fingerprint(body),
  };
};

describe("reposts", () => {
  test("normalisation ignores case, digits, punctuation and spacing", () => {
    expect(fingerprint("We need  Python, ref 123!\nApply now please.")).toEqual(
      fingerprint("we need python ref 9 apply NOW please"),
    );
    expect(fingerprint(" 12 - 34 ")).toHaveLength(0);
  });

  test("merges exact and nearly exact copies of one employer's ad in one month", () => {
    const find = repostFinder<ReturnType<typeof ad>>();
    const first = ad({});
    expect(find(first)).toBeNull();
    expect(find(ad({}))).toBe(first);
    const edited = ad({ text: `${text} Malmo.` });
    expect(similarity(first.print, edited.print)).toBeGreaterThan(0.9);
    expect(find(edited)).toBe(first);
  });

  test("keeps another month, employer, skill set or text apart", () => {
    const find = repostFinder<ReturnType<typeof ad>>();
    expect(find(ad({}))).toBeNull();
    expect(find(ad({ month: "2023-01" }))).toBeNull();
    expect(find(ad({ employer: "Other AB" }))).toBeNull();
    expect(find(ad({ skills: ["java"] }))).toBeNull();
    expect(find(ad({ text: "A completely different description of another job entirely." }))).toBe(
      null,
    );
  });

  test("never merges ads without an employer or a description", () => {
    const find = repostFinder<ReturnType<typeof ad>>();
    for (const over of [{ employer: "" }, { text: "" }]) {
      expect(find(ad(over))).toBeNull();
      expect(find(ad(over))).toBeNull();
    }
  });
});
