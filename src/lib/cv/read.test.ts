import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MAX_CV_BYTES, readCvFile, readCvText, type CvResult } from "./index";

// The PDFs are written by fixtures/make.py and inter.mjs; everything in them is invented.
const fixture = (name: string, as = `${name}.pdf`) =>
  new File([readFileSync(new URL(`./fixtures/${name}.pdf`, import.meta.url))], as);
const found = (result: CvResult) => (result.ok ? result.skills.map((s) => s.slug) : result.problem);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.doUnmock("./pdf");
  vi.doUnmock("../extract/cv");
  vi.resetModules();
});

describe("a CV as a PDF", () => {
  test("gives the skills of one column, also a phrase that wraps", async () => {
    expect(found(await readCvFile(fixture("plain")))).toEqual(
      "python postgresql docker machine-learning kubernetes c-sharp cpp dotnet typescript".split(
        " ",
      ),
    );
  });

  test("reads the signs that Inter writes as private-use glyphs", async () => {
    const result = await readCvFile(fixture("inter"));
    expect(found(result)).toEqual("cpp c-sharp sql ci-cd aws objective-c".split(" "));
    expect(result.ok && result.skills[0]?.line).toBe("C++, C#, T-SQL, CI/CD, (AWS)");
  });

  test("never joins a sidebar to the main column", async () => {
    const result = await readCvFile(fixture("columns"));
    expect(found(result)).toEqual("python docker terraform kubernetes spring java".split(" "));
    expect(result.ok && result.skills[0]?.line).toBe("Python");
  });

  test("reads letter-spaced text", async () => {
    expect(found(await readCvFile(fixture("spaced")))).toEqual(
      "javascript react docker linux typescript graphql".split(" "),
    );
  });

  test("gives text turned a quarter round its lines", async () => {
    const result = await readCvFile(fixture("turned"));
    expect(result.ok && result.skills.map((s) => s.line)).toEqual([
      "Python",
      "Docker",
      "Wrote services in Kotlin.",
    ]);
  });

  test("reads what was typed into a form", async () => {
    expect(found(await readCvFile(fixture("form")))).toEqual(["terraform", "linux"]);
  });

  test("reads a table of labels and lists across, so that the hobbies stay out", async () => {
    const result = await readCvFile(fixture("table"));
    expect(found(result)).toEqual("c-sharp typescript dotnet react mongodb redis".split(" "));
  });

  test("says how much of a long file was read", async () => {
    expect(await readCvFile(fixture("long"))).toMatchObject({ pagesRead: 30, pages: 32 });
  });
});

describe("problems", () => {
  test.each([
    ["locked", "locked"],
    ["truncated", "broken"],
    ["image", "no-text"],
    // Named CJK encodings need cMap files, which are not shipped.
    ["cid", "no-text"],
  ])("%s.pdf is %s", async (name, problem) => {
    expect(await readCvFile(fixture(name))).toEqual({ ok: false, problem });
  });

  test("not-pdf: neither named nor headed as one", async () => {
    const file = new File(["Python and Docker"], "cv.docx");
    expect(found(await readCvFile(file))).toBe("not-pdf");
  });

  test("broken: named as a PDF without being one", async () => {
    expect(found(await readCvFile(new File(["Python"], "cv.pdf")))).toBe("broken");
  });

  test("a PDF under another name is read", async () => {
    expect(found(await readCvFile(fixture("plain", "cv")))).toContain("python");
  });

  test("not-pdf: a file that cannot be read, such as a dropped folder", async () => {
    const file = new File([], "folder");
    file.slice = () => {
      throw new DOMException("gone", "NotReadableError");
    };
    expect(await readCvFile(file)).toEqual({ ok: false, problem: "not-pdf" });
  });

  test("too-big: refused before it is read", async () => {
    const file = new File([new Uint8Array(MAX_CV_BYTES + 1)], "cv.pdf");
    const slice = vi.spyOn(file, "slice");
    expect(found(await readCvFile(file))).toBe("too-big");
    expect(slice).not.toHaveBeenCalled();
  });

  test("no-skills and no-text of pasted text", async () => {
    expect(found(await readCvText("I bake bread."))).toBe("no-skills");
    expect(found(await readCvText("  \n 2021 "))).toBe("no-text");
    expect(found(await readCvText("SQL"))).toEqual(["sql"]);
  });

  test("unavailable: our own chunks cannot be loaded", async () => {
    vi.doMock("./pdf", () => {
      throw new Error("offline");
    });
    vi.doMock("../extract/cv", () => {
      throw new Error("offline");
    });
    const cv = await import("./index");
    expect(await cv.readCvFile(fixture("plain"))).toEqual({ ok: false, problem: "unavailable" });
    expect(await cv.readCvText("Python")).toEqual({ ok: false, problem: "unavailable" });
  });

  test("unavailable: the worker cannot be loaded", async () => {
    vi.stubGlobal(
      "Worker",
      class extends EventTarget {
        constructor() {
          super();
          setTimeout(() => this.dispatchEvent(new Event("error")));
        }
        terminate() {}
      },
    );
    expect(found(await readCvFile(fixture("plain")))).toBe("unavailable");
  });

  test("broken: no answer within 30 seconds, and the worker is ended", async () => {
    const terminate = vi.fn();
    let asked = () => {};
    const posted = new Promise<void>((resolve) => (asked = resolve));
    vi.stubGlobal(
      "Worker",
      class extends EventTarget {
        constructor() {
          super();
          queueMicrotask(() => this.dispatchEvent(new Event("message")));
        }
        postMessage(message: { action?: string }) {
          if (message.action === "GetDocRequest") asked();
        }
        terminate = terminate;
      },
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const result = readCvFile(fixture("plain"));
    await posted;
    await vi.advanceTimersByTimeAsync(31_000);
    expect(found(await result)).toBe("broken");
    expect(terminate).toHaveBeenCalled();
  });

  test("an aborted read rejects with the reason", async () => {
    const controller = new AbortController();
    const result = readCvFile(fixture("plain"), controller.signal);
    controller.abort(new Error("another file was chosen"));
    await expect(result).rejects.toThrow("another file was chosen");
  });
});
