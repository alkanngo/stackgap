import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readJson, readQuality, summarySchema } from "./quality";

const folder = () => mkdtemp(join(tmpdir(), "quality-"));

describe("readQuality", () => {
  it("is empty while the files are missing", async () => {
    expect(await readQuality(await folder())).toEqual({ summary: null, results: null });
  });

  it("fails on a file that is there and wrong, instead of calling it missing", async () => {
    const path = join(await folder(), "extraction.json");
    await writeFile(path, '{"precision": "high"}');
    await expect(readJson(path, summarySchema)).rejects.toThrow();
  });
});
