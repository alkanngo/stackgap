import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Requirement } from "@/contract";
import { getSql } from "@/db/client";
import { createTestDatabase, insertAd } from "@/server/testing";
import { findExampleAd } from "./worked-example";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

async function ad(id: string, language: string, skills: Record<string, Requirement>) {
  const full = await insertAd({ id, skills });
  await getSql()`update ads set language = ${language} where id = ${full}`;
}

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(() => database?.drop());

const pick = () => findExampleAd(getSql(), ["sql", "git", "css"]);

describe("findExampleAd", () => {
  it("takes only English ads with 4 to 7 skills, the most requirement kinds first", async () => {
    const three = { sql: "required", git: "unknown", java: "preferred" } as const;
    await ad("swedish", "sv", { ...three, docker: "preferred" });
    await ad("too-few", "en", three);
    expect(await pick()).toBeNull();

    await ad("b-two-kinds", "en", {
      sql: "required",
      git: "required",
      java: "preferred",
      go: "preferred",
    });
    expect(await pick()).toBe("platsbanken:b-two-kinds");

    await ad("c-short", "en", {
      sql: "preferred",
      git: "preferred",
      java: "required",
      docker: "unknown",
    });
    expect(await pick()).toBe("platsbanken:c-short");

    await ad("d-match", "en", {
      sql: "required",
      git: "unknown",
      css: "required",
      java: "preferred",
    });
    expect(await pick()).toBe("platsbanken:d-match");
  });
});
