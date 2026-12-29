/** The SQL used for sorting and filtering must agree with src/lib/match. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Requirement } from "@/contract";
import { compareBest, scoreAd } from "@/lib/match";
import { findJobs, findJobSkills, type Job, type JobsArgs } from "./jobs";
import { createTestDatabase, insertAd } from "./testing";

const SLUGS = ["react", "typescript", "python", "go", "sql", "java", "css", "html"];
const REQUIREMENTS: Requirement[] = ["required", "unknown", "preferred"];
const AD_COUNT = 120;

/** Deterministic pseudo-random numbers, so a failure can be reproduced. */
let state = 1;
const random = (n: number) => {
  state = (state * 48271) % 2147483647;
  return state % n;
};

let database: Awaited<ReturnType<typeof createTestDatabase>>;
const adSkills = new Map<string, { slug: string; requirement: Requirement }[]>();

beforeAll(async () => {
  database = await createTestDatabase();
  for (let i = 0; i < AD_COUNT; i++) {
    const skills: Record<string, Requirement> = {};
    for (let n = random(7); n > 0; n--) {
      skills[SLUGS[random(SLUGS.length)]!] = REQUIREMENTS[random(3)]!;
    }
    const id = await insertAd({ id: String(i), skills });
    adSkills.set(
      id,
      Object.entries(skills).map(([slug, requirement]) => ({ slug, requirement })),
    );
  }
});

afterAll(() => database?.drop());

async function all(args: JobsArgs): Promise<Job[]> {
  const jobs: Job[] = [];
  let after: string | null = null;
  do {
    const page = await findJobs({ ...args, first: 17, after });
    jobs.push(...page.edges.map((e) => e.node));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return jobs;
}

const stacks = [[], ["react"], ["react", "typescript", "css"], ["python", "sql", "go"], SLUGS];
describe.each(stacks.map((s) => ({ name: s.join(",") || "nothing", mine: s })))(
  "with $name",
  ({ mine }) => {
    const results = () =>
      new Map([...adSkills].map(([id, skills]) => [id, scoreAd(skills, new Set(mine))]));

    test("over, short and minMatch filter the same ads", async () => {
      const expected = results();
      const ids = (pick: (r: ReturnType<typeof scoreAd>) => boolean) =>
        [...expected]
          .filter(([, r]) => pick(r))
          .map(([id]) => id)
          .sort();
      const got = async (filter: JobsArgs["filter"]) =>
        (await all({ mySkills: mine, filter })).map((j) => j.id).sort();

      expect(await got({ over: true })).toEqual(ids((r) => r.over));
      expect(await got({ over: false })).toEqual(ids((r) => r.scored && !r.over));
      for (const minMatch of [0, 50, 70, 100]) {
        expect(await got({ minMatch })).toEqual(
          ids((r) => r.scored && 100 * r.have >= minMatch * r.total),
        );
      }
    });

    test("sort MATCH gives the order of the best ads, page by page", async () => {
      const jobs = await all({ sort: "MATCH", mySkills: mine });
      // The same ads in the client's hands: newest first (no date here, so by id), then sorted.
      const expected = [...adSkills]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([id, skills]) => ({
          id,
          ...scoreAd(skills, new Set(mine)),
          matched: skills.filter((s) => mine.includes(s.slug)).length,
        }))
        .sort(compareBest);
      expect(jobs.map((j) => j.id)).toEqual(expected.map((e) => e.id));
    });
  },
);

test("an ad exactly on the line is over in SQL and in the library", async () => {
  // Held 4 + 3 = 7 of 4 + 3 + 3 = 10 half-weights: exactly 70 %.
  const id = await insertAd({
    id: "line",
    skills: { react: "required", typescript: "unknown", python: "unknown" },
  });
  const mine = ["react", "typescript"];
  const skills = (await findJobSkills([id])).get(id)!;
  expect(scoreAd(skills, new Set(mine))).toMatchObject({ have: 7, total: 10, over: true });
  const over = await all({ mySkills: mine, filter: { over: true, minMatch: 70 } });
  expect(over.map((j) => j.id)).toContain(id);
});
