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
  return [...before.over.keys()].filter((ad) => !before.over[ad] && after.over[ad]).length;
}

it("offers what reaches an ad that names one of the stack, and counts every ad it brings", () => {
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
      expect(
        ads.some((ad) => model.have[ad]! > 0),
        `${mine}`,
      ).toBe(true);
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

it("promises the matches after minus before, for 200 stacks, singles and pairs", () => {
  let seed = 11;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  const counted = { singles: 0, pairs: 0 };
  for (let n = 0; n < 200; n++) {
    const mine = [...new Set(Array.from({ length: 1 + random(6) }, () => `s${random(40)}`))];
    const model = fieldModel(payload, mine);
    const gained = (added: number[]) =>
      fieldModel(payload, [...mine, ...added.map((i) => payload.skills[i]!.slug)]).over.length -
      model.over.length;
    for (const row of model.rows) {
      counted.singles++;
      expect(row.moved, `${mine} + s${row.skill}`).toBe(gained([row.skill]));
    }
    for (const skill of topNextSkills(index, mine, 5)) {
      expect(skill.adsMoved).toBe(gained([index.indexBySlug.get(skill.slug)!]));
    }
    for (const { first, second, ads } of closestSteps(payload, model).pairs) {
      counted.pairs++;
      expect(ads, `${mine} + s${first}, s${second}`).toBe(gained([first, second]));
    }
  }
  expect(counted.singles).toBeGreaterThan(200);
  expect(counted.pairs).toBeGreaterThan(20);
}, 60_000);

it("breaks a tie between next skills by total gain, as the report does, not by name", () => {
  let byGain = 0;
  for (let a = 0; a < 40; a++) {
    for (const mine of [[`s${a}`], [`s${a}`, `s${(a + 7) % 40}`, `s${(a + 19) % 40}`]]) {
      const rows = fieldModel(payload, mine).rows;
      const slugs = rows.map((row) => payload.skills[row.skill]!.slug);
      expect(slugs, `${mine}`).toEqual(topNextSkills(index, mine, rows.length).map((s) => s.slug));
      byGain += rows.filter(
        (row, i) => i > 0 && row.moved === rows[i - 1]!.moved && slugs[i]! < slugs[i - 1]!,
      ).length;
    }
  }
  // some ties do go against the names' order
  expect(byGain).toBeGreaterThan(0);
});
