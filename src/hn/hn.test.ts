// All posts below are made up, for tests only.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  aggregateThreads,
  employerOf,
  monthsWithoutThread,
  readPrevious,
  skillsOfPost,
  writeHn,
} from "./aggregate";
import { downloadThreads } from "./download";
import { postsOf, threadOf, toPost, trimItem } from "./posts";
import { isUnfinished, lastDayOf, quarterOfMonth } from "./quarters";
import { refreshHn } from "./refresh";
import { EXTRACTOR_VERSION } from "../lib/extract";

const comment = (id: number, text: string, parent = 1) => ({ id, parent, text });

describe("threads", () => {
  test("only the monthly hiring threads since 2016", () => {
    const titles = [
      [5, "Ask HN: Who is hiring? (April 2016)"],
      [1, "Ask HN: Who is hiring? (January 2016)"],
      [2, "Ask HN: Who wants to be hired? (January 2016)"],
      [3, "Ask HN: Freelancer? Seeking freelancer? (January 2016)"],
      [4, "Ask HN: Who is hiring right now?"],
      [6, "Ask HN: Who is hiring? (December 2015)"],
      [7, undefined],
    ] as const;
    expect(titles.flatMap(([id, title]) => threadOf({ id, title }) ?? [])).toEqual([
      { id: 5, month: "2016-04" },
      { id: 1, month: "2016-01" },
    ]);
  });
});

describe("posts", () => {
  test("HTML becomes lines, links and entities become text, the first line is the title", () => {
    const post = toPost(
      comment(
        9,
        "Testco | Backend &amp; data | REMOTE<p>We use Python &#x2F; Django.<p>" +
          '<a href="https:&#x2F;&#x2F;example.test&#x2F;jobs" rel="nofollow">https:&#x2F;&#x2F;example.test&#x2F;jobs</a>',
      ),
    )!;
    expect(post.title).toBe("Testco | Backend & data | REMOTE");
    expect(post.text).toBe("We use Python / Django.\nhttps://example.test/jobs");
  });

  test("deleted, dead, flagged, empty and missing comments, and replies, are not posts", () => {
    const by = "test";
    const comments = [
      comment(2, "Testco | Engineer"),
      trimItem({ id: 3, by, parent: 1, deleted: true }),
      trimItem({ id: 4, parent: 1, text: "Testco" }),
      comment(5, "<p> </p>"),
      comment(6, "[flagged]"),
      comment(7, "A reply", 2),
      // A top-level reply that is a question still counts: one post is one ad.
      comment(8, "Is this thread monthly?"),
      trimItem({ id: 9, by, parent: 1, dead: true, text: "Testco | Python" }),
      null,
      { id: 10, parent: 1 },
    ];
    expect(postsOf(1, comments).map((p) => p.id)).toEqual([2, 8]);
  });

  test("the author is dropped, and the text of a dead item too", () => {
    const item = { id: 2, by: "zzz-author", parent: 1, time: 5, text: "Testco | Engineer" };
    expect(trimItem(item)).toEqual({ id: 2, parent: 1, time: 5, text: "Testco | Engineer" });
    expect(trimItem({ ...item, dead: true })).toEqual({ id: 2, time: 5, dead: true });
  });
});

describe("skills", () => {
  test("the employer is the first of several segments", () => {
    expect(employerOf("Testco | Engineer | Remote")).toBe("Testco");
    expect(employerOf("We are hiring engineers")).toBeNull();
  });

  test("REMOTE and ONSITE are not skills, languages in a list are", () => {
    const post = { id: 1, title: "Testco | Engineer | REMOTE or ONSITE", text: "" };
    expect(skillsOfPost(post)).toEqual([]);
    const listed = { ...post, text: "Stack: Python, Go, C, R." };
    expect(skillsOfPost(listed).sort()).toEqual(["c", "go", "python", "r"]);
    expect(skillsOfPost({ ...post, text: "Go to our page. Our R&D team." })).toEqual([]);
  });
});

describe("quarters", () => {
  test("a month's quarter, its last day, and whether it was over", () => {
    expect(["2016-01", "2016-03", "2016-04", "2026-12"].map(quarterOfMonth)).toEqual([
      "2016-Q1",
      "2016-Q1",
      "2016-Q2",
      "2026-Q4",
    ]);
    expect(lastDayOf("2026-Q1")).toBe("2026-03-31");
    expect(lastDayOf("2026-Q4")).toBe("2026-12-31");
    expect(isUnfinished("2026-Q4", "2026-12-31")).toBe(true);
    expect(isUnfinished("2026-Q4", "2027-01-01")).toBe(false);
    expect(isUnfinished("2026-Q3", "2026-12-31")).toBe(false);
  });

  test("a quarter pools its threads, a skill counts once per post", () => {
    const post = (id: number, text: string) => ({ id, title: "Testco | Engineer", text });
    const file = aggregateThreads([
      { id: 1, month: "2016-01", posts: [post(1, "Python, Python and Java."), post(2, "")] },
      { id: 2, month: "2016-03", posts: [post(3, "Python.")] },
      { id: 3, month: "2016-04", posts: [post(4, "Java.")] },
    ]);
    expect(file.quarters).toEqual([
      { quarter: "2016-Q1", threads: 2, ads: 3, skills: { java: 1, python: 2 } },
      { quarter: "2016-Q2", threads: 1, ads: 1, skills: { java: 1 } },
    ]);
  });

  test("months without a thread are listed", () => {
    expect(monthsWithoutThread(["2016-11", "2017-02"])).toEqual(["2016-12", "2017-01"]);
    expect(monthsWithoutThread([])).toEqual([]);
  });

  test("the file holds counts only, and its day moves only with them", () => {
    const dir = mkdtempSync(join(tmpdir(), "hn-"));
    const path = join(dir, "hn.json");
    const file = aggregateThreads([
      { id: 1, month: "2016-01", posts: [{ id: 2, title: "Zzz Testco | Python", text: "" }] },
    ]);
    writeHn(file, "2000-01-01", path);
    writeHn(file, "2000-02-02", path);
    const written = readFileSync(path, "utf8");
    rmSync(dir, { recursive: true });
    expect(JSON.parse(written).generated).toBe("2000-01-01");
    expect(written).not.toContain("Testco");
  });

  test("the day moves when a quarter that was not over is read after its end", () => {
    const dir = mkdtempSync(join(tmpdir(), "hn-"));
    const path = join(dir, "hn.json");
    const file = aggregateThreads([{ id: 1, month: "2016-01", posts: [] }]);
    writeHn(file, "2016-03-31", path);
    writeHn(file, "2016-04-01", path);
    const { generated } = readPrevious(path)!;
    rmSync(dir, { recursive: true });
    expect(generated).toBe("2016-04-01");
  });
});

/** Made-up items behind the official API's paths. Every request is noted. */
function api(items: Record<number, object | null>, submitted: number[]) {
  const asked: string[] = [];
  let live = 0;
  const peak = { value: 0 };
  const fetchJson = async (url: string) => {
    const path = url.replace("https://hacker-news.firebaseio.com/v0/", "");
    asked.push(path);
    peak.value = Math.max(peak.value, ++live);
    await new Promise((resolve) => setTimeout(resolve, 1));
    live -= 1;
    if (path === "user/whoishiring.json") return { id: "whoishiring", submitted };
    const id = Number(/^item\/(\d+)\.json$/.exec(path)![1]);
    if (!(id in items)) throw new Error(`unexpected ${path}`);
    return items[id];
  };
  return { asked, peak, fetchJson };
}

const at = (day: string) => Date.parse(`${day}T16:00:00Z`) / 1000;
const story = (id: number, title: string, day: string, kids: number[] = []) => ({
  id,
  by: "whoishiring",
  type: "story",
  title: `Ask HN: ${title}`,
  time: at(day),
  kids,
});
const reply = (id: number, parent: number, more: object = {}) => ({
  id,
  by: "zzz-author",
  parent,
  text: "Testco | Python",
  ...more,
});

describe("download", () => {
  const items = {
    100: story(100, "Who is hiring? (May 2016)", "2016-05-02", [101, 102, 103, 104, 105]),
    101: reply(101, 100),
    102: reply(102, 100, { dead: true }),
    103: { id: 103, deleted: true, parent: 100 },
    104: null,
    105: reply(105, 100, { text: "" }),
    90: story(90, "Who wants to be hired? (May 2016)", "2016-05-02", [91]),
  };

  test("reads the list, then the items and the hiring threads' comments", async () => {
    const { asked, fetchJson } = api(items, [100, 90]);
    const threads = await downloadThreads({ cache: undefined, fetchJson });
    expect(asked).toEqual([
      "user/whoishiring.json",
      "item/100.json",
      "item/90.json",
      ...[101, 102, 103, 104, 105].map((id) => `item/${id}.json`),
    ]);
    expect(threads.map((t) => [t.month, t.posts.map((p) => p.id)])).toEqual([["2016-05", [101]]]);
  });

  test("at most four requests are in flight", async () => {
    const kids = Array.from({ length: 30 }, (_, i) => 200 + i);
    const many = Object.fromEntries(kids.map((id) => [id, reply(id, 1)]));
    const stories = Array.from({ length: 9 }, (_, i) => i + 1);
    for (const id of stories) {
      many[id] = story(id, "Who is hiring? (May 2016)", "2016-05-02", kids) as never;
    }
    const { peak, fetchJson } = api(many, stories);
    await downloadThreads({ cache: undefined, fetchJson });
    expect(peak.value).toBe(4);
  });

  test("the cache holds no author, and what it holds is not asked for again", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hn-cache-"));
    const first = api(items, [100, 90]);
    const read = await downloadThreads({ cache: dir, fetchJson: first.fetchJson });
    const kept = readdirSync(dir).map((name) => readFileSync(join(dir, name), "utf8"));
    const again = api(items, [100, 90]);
    const reread = await downloadThreads({ cache: dir, fetchJson: again.fetchJson });
    rmSync(dir, { recursive: true });
    expect(kept).toHaveLength(7);
    expect(kept.join()).not.toMatch(/zzz-author|whoishiring|"by"/);
    expect(again.asked).toEqual(["user/whoishiring.json"]);
    expect(reread).toEqual(read);
  });

  test("a thread of the current quarter is not cached", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hn-cache-"));
    const { fetchJson } = api(items, [100, 90]);
    await downloadThreads({ cache: dir, fetchJson, today: "2016-06-30" });
    const names = readdirSync(dir);
    rmSync(dir, { recursive: true });
    expect(names).not.toContain("item-100.json");
    expect(names).toContain("item-101.json");
  });
});

describe("refresh", () => {
  const closed = { quarter: "2016-Q1", threads: 3, ads: 7, skills: { java: 2 } };
  const old = { quarter: "2016-Q2", threads: 2, ads: 1, skills: {} };
  const items = {
    // Newest first: May and April of the quarter being read, then March.
    300: story(300, "Who is hiring? (May 2016)", "2016-05-02", [301]),
    301: reply(301, 300),
    200: story(200, "Who is hiring? (April 2016)", "2016-04-01", [201]),
    201: reply(201, 200),
    100: story(100, "Who is hiring? (March 2016)", "2016-03-01", [101]),
  };

  async function run(generated: string, extra: object = {}) {
    const dir = mkdtempSync(join(tmpdir(), "hn-"));
    const path = join(dir, "hn.json");
    const file = {
      generated,
      version: 1,
      extractorVersion: EXTRACTOR_VERSION,
      quarters: [closed, old],
    };
    writeFileSync(path, JSON.stringify(file));
    const calls = api({ ...items, ...extra }, [300, 200, 100, 50]);
    try {
      await refreshHn({
        path,
        cache: undefined,
        today: "2016-05-20",
        fetchJson: calls.fetchJson,
      });
      return { asked: calls.asked, written: readPrevious(path)! };
    } finally {
      rmSync(dir, { recursive: true });
    }
  }

  test("a quarter that is over is taken from the file and never asked for", async () => {
    const { asked, written } = await run("2016-05-01");
    // Both months wanted have their thread, so nothing older is asked for.
    expect(asked).toEqual([
      "user/whoishiring.json",
      "item/300.json",
      "item/200.json",
      "item/201.json",
      "item/301.json",
    ]);
    expect(written.quarters[0]).toEqual(closed);
    expect(written.quarters[1]).toMatchObject({ quarter: "2016-Q2", threads: 2, ads: 2 });
  });

  test("before a new quarter has a thread, one older item shows where to stop", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hn-"));
    const path = join(dir, "hn.json");
    const quarters = [closed, { ...old, threads: 2 }];
    const file = { generated: "2016-07-01", version: 1, extractorVersion: EXTRACTOR_VERSION };
    writeFileSync(path, JSON.stringify({ ...file, quarters }));
    const { asked, fetchJson } = api(items, [300, 200, 100, 50]);
    const written = await refreshHn({ path, cache: undefined, today: "2016-07-01", fetchJson });
    rmSync(dir, { recursive: true });
    expect(asked).toEqual(["user/whoishiring.json", "item/300.json"]);
    expect(written.quarters).toEqual(quarters);
  });

  test("a new extractor version reads nothing by itself, and leaves the file alone", async () => {
    const calls = api(items, [300, 200, 100, 50]);
    const dir = mkdtempSync(join(tmpdir(), "hn-"));
    const path = join(dir, "hn.json");
    const before = JSON.stringify({
      generated: "2016-05-01",
      version: 1,
      extractorVersion: EXTRACTOR_VERSION - 1,
      quarters: [closed],
    });
    writeFileSync(path, before);
    await expect(
      refreshHn({ path, cache: undefined, today: "2016-05-20", fetchJson: calls.fetchJson }),
    ).rejects.toThrow(/--all/);
    const after = readFileSync(path, "utf8");
    rmSync(dir, { recursive: true });
    expect(after).toBe(before);
    expect(calls.asked).toEqual([]);
  });

  test("everything is read anew only when asked for, and the run says so", async () => {
    const threads = {
      101: reply(101, 100),
      102: reply(102, 50),
      103: reply(103, 40),
      100: story(100, "Who is hiring? (March 2016)", "2016-03-01", [101]),
      50: story(50, "Who is hiring? (February 2016)", "2016-02-01", [102]),
      40: story(40, "Who is hiring? (January 2016)", "2016-01-04", [103]),
    };
    for (const [extra, version] of [
      [{ all: true }, EXTRACTOR_VERSION],
      [{ all: true }, EXTRACTOR_VERSION - 1],
    ] as const) {
      const calls = api({ ...items, ...threads }, [300, 200, 100, 50, 40]);
      const dir = mkdtempSync(join(tmpdir(), "hn-"));
      const path = join(dir, "hn.json");
      writeFileSync(
        path,
        JSON.stringify({
          generated: "2016-05-01",
          version: 1,
          extractorVersion: version,
          quarters: [closed],
        }),
      );
      const log: string[] = [];
      const file = await refreshHn({
        ...extra,
        path,
        cache: undefined,
        today: "2016-05-20",
        fetchJson: calls.fetchJson,
        log: (line) => log.push(line),
      });
      rmSync(dir, { recursive: true });
      expect(calls.asked).toContain("item/103.json");
      expect(file.quarters.map((q) => [q.quarter, q.threads, q.ads])).toEqual([
        ["2016-Q1", 3, 3],
        ["2016-Q2", 2, 2],
      ]);
      expect(log[0]).toMatch(/^reading every thread anew/);
    }
  });

  test("fewer threads than the file has is an error", async () => {
    await expect(run("2016-05-01", { 200: null })).rejects.toThrow("fewer threads");
  });
});
