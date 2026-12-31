// All posts below are made up, for tests only.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  aggregateThreads,
  employerOf,
  monthsWithoutThread,
  skillsOfPost,
  writeHn,
} from "./aggregate";
import { downloadThreads } from "./download";
import { hiringThreads, postsOf, toPost } from "./posts";
import { isUnfinished, lastDayOf, quarterOfMonth } from "./quarters";

const comment = (id: number, text: string | null, author: string | null = "test", parent = 1) => ({
  id,
  parent_id: parent,
  author,
  text,
});

describe("threads", () => {
  test("only the monthly hiring threads since 2016, oldest first", () => {
    const hits = [
      { objectID: "5", title: "Ask HN: Who is hiring? (April 2016)" },
      { objectID: "1", title: "Ask HN: Who is hiring? (January 2016)" },
      { objectID: "2", title: "Ask HN: Who wants to be hired? (January 2016)" },
      { objectID: "3", title: "Ask HN: Freelancer? Seeking freelancer? (January 2016)" },
      { objectID: "4", title: "Ask HN: Who is hiring right now?" },
      { objectID: "6", title: "Ask HN: Who is hiring? (December 2015)" },
      { objectID: "7", title: null },
    ];
    expect(hiringThreads({ nbHits: hits.length, hits })).toEqual([
      { id: 1, month: "2016-01" },
      { id: 5, month: "2016-04" },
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

  test("deleted and empty comments, and replies to replies, are not posts", () => {
    const item = {
      id: 1,
      children: [
        comment(2, "Testco | Engineer"),
        comment(3, null),
        comment(4, "Testco", null),
        comment(5, "<p> </p>"),
        comment(6, "[flagged]"),
        comment(7, "A reply", "test", 2),
        // A top-level reply that is a question still counts: one post is one ad.
        comment(8, "Is this thread monthly?"),
      ],
    };
    expect(postsOf(item).map((p) => p.id)).toEqual([2, 8]);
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
});

describe("download", () => {
  test("reads the list, then one item tree per thread", async () => {
    const urls: string[] = [];
    const threads = await downloadThreads({
      cache: undefined,
      fetchJson: async (url) => {
        urls.push(url);
        return url.includes("/items/")
          ? { id: 1, children: [comment(2, "Testco | Engineer")] }
          : { nbHits: 1, hits: [{ objectID: "1", title: "Ask HN: Who is hiring? (May 2016)" }] };
      },
    });
    expect(urls).toHaveLength(2);
    expect(urls[1]).toBe("https://hn.algolia.com/api/v1/items/1");
    expect(threads.map((t) => [t.month, t.posts.length])).toEqual([["2016-05", 1]]);
  });
});
