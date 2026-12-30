/** Advice to someone with a narrow stack speaks only of ads that name one of their skills. */
import { expect, it } from "vitest";
import { countsForAdvice, createFieldIndex, scoreAll, topNextSkills } from "../lib/match";
import { closers } from "./model";
import { closestSteps, fieldModel } from "./summary";
import { syntheticPayload } from "./test-payload";

const payload = syntheticPayload(3000);
const index = createFieldIndex(payload);
const stacks = [["s0"], ["s7"], ["s39"], ["s30", "s31"], ["s0", "s1", "s2", "s3"]];

/** The same from the ads one by one. */
function byHand(mine: string[], added: string[]) {
  const before = scoreAll(index, mine);
  const after = scoreAll(index, [...mine, ...added]);
  return [...before.over.keys()].filter(
    (ad) => before.have[ad]! > 0 && !before.over[ad] && after.over[ad],
  ).length;
}

it("counts a pair and a lone next skill from ads that name one of the stack", () => {
  let pairs = 0;
  for (const mine of stacks) {
    const model = fieldModel(payload, mine);
    for (const { first, second, ads } of closestSteps(payload, model).pairs) {
      pairs++;
      const added = [payload.skills[first]!.slug, payload.skills[second]!.slug];
      expect(ads, `${mine} + ${added}`).toBe(byHand(mine, added));
    }
    for (const skill of topNextSkills(index, mine, 99)) {
      expect(skill.adsMoved, `${mine} + ${skill.slug}`).toBe(byHand(mine, [skill.slug]));
    }
    if (model.over.length > 0) continue;
    for (const ads of closers(payload, model).values()) {
      for (const ad of ads) expect(model.have[ad]!, `${mine}`).toBeGreaterThan(0);
    }
  }
  expect(pairs).toBeGreaterThan(0);
});

it("says which ads count", () => {
  const nothing = { matches: 0, owned: 1 };
  expect(countsForAdvice(0, { ...nothing, pair: true })).toBe(false);
  expect(countsForAdvice(0, { ...nothing, pair: false })).toBe(false);
  expect(countsForAdvice(0, { matches: 3, owned: 1, pair: true })).toBe(false);
  expect(countsForAdvice(0, { matches: 3, owned: 1, pair: false })).toBe(true);
  expect(countsForAdvice(2, { ...nothing, pair: true })).toBe(true);
});
