import { describe, expect, test } from "vitest";
import { findContacts, isContactSentence, redactContacts, scrubTitle } from "./scrub";

// Made-up addresses and numbers; no real person or ad.
describe("scrub", () => {
  test.each([
    "test.person@example.com",
    "test (at) example.se",
    "test[at]example[dot]com",
    "test snabel-a example punkt se",
    "test at example dot com",
    "070-000 00 00",
    "0700000000",
    "08-000 000 00",
    "08 - 000 00 00",
    "+46 70 000 00 00",
    "+46 (0)8-000 00 00",
    "0046700000000",
    "031-00 00 00",
    "+34 600 00 00 00",
    "(555) 000-0000",
    "555.000.0000",
    "Tel: 12 34 567",
  ])("finds %s", (value) => {
    expect(findContacts(`Reach us: ${value} today`).length).toBeGreaterThan(0);
    expect(redactContacts(`Reach us: ${value} today`)).toBe("Reach us: today");
  });

  test.each([
    "Founded 2020-2025 with 10 000 customers.",
    "Apply before 2027-01-07.",
    "Salary 45 000 - 55 000 SEK.",
    "We follow ISO 27001 and ISO 9001.",
    "Version 0.1.2 of Node.js at Google.",
    "Office at Example Street 100 01.",
    "https://job-boards.greenhouse.io/example/jobs/6000000004",
    "https://jobs.ashbyhq.com/example/a0b46de3-0617-4100-8623-012345678901",
  ])("leaves %s alone", (value) => {
    expect(findContacts(value)).toEqual([]);
  });

  test("recognises sentences naming a contact person", () => {
    expect(isContactSentence("Kontakta Testa Testsson för frågor.")).toBe(true);
    expect(isContactSentence("Contact our recruiter Alex for details.")).toBe(true);
    expect(isContactSentence("Questions? Talk to Alex Example.")).toBe(true);
    expect(isContactSentence("Hör av dig till Testa om du undrar något.")).toBe(true);
    expect(isContactSentence("You are the main contact for our AWS platform.")).toBe(false);
    expect(isContactSentence("Questions about Apache Kafka come up daily.")).toBe(false);
  });

  test("titles lose contact tails but keep the role", () => {
    expect(scrubTitle("Java developer - contact Test Testsson")).toBe("Java developer");
    expect(scrubTitle("Java developer, ring 070-000 00 00")).toBe("Java developer");
    expect(scrubTitle("Senior Developer (.NET) - Stockholm")).toBe(
      "Senior Developer (.NET) - Stockholm",
    );
  });
});
