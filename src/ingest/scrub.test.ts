import { describe, expect, test } from "vitest";
import {
  findContacts,
  isContactSentence,
  redactContacts,
  scrubTitle,
  removeSignOffs,
  removeListedNames,
} from "./scrub";
import { hasContact } from "./verify";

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

  test.each([
    ["Vid frågor, vänligen kontakta:\nTesta Testsson,", "Vid frågor, vänligen kontakta:"],
    ["## Kontaktpersoner\nTesta Testsson, chef\n\nProv Provsson", "## Kontaktpersoner\n"],
    ["Contact:\n- Test Example | Recruiter\nApply today.", "Contact:\nApply today."],
    ["## Business Manager: Testa Testsson", "## Business Manager: "],
    ["Rekryterande chef: Testa Testsson, avdelning syd", "Rekryterande chef: , avdelning syd"],
  ])("removes a listed contact from %j", (input, expected) => {
    expect(removeListedNames(input)).toBe(expected);
    expect(redactContacts(input)).not.toMatch(/Testsson|Provsson|Test Example/);
  });

  test.each([
    "Questions you will work on:\nMachine Learning",
    "Contact:\nMicrosoft Azure",
    "Tech Lead: React Native",
    "Business Manager: Data Platform",
    "You are the main contact:\nfor our platform.",
  ])("keeps %j", (input) => {
    expect(removeListedNames(input)).toBe(input);
  });

  test("titles lose contact tails but keep the role", () => {
    expect(scrubTitle("Java developer - contact Test Testsson")).toBe("Java developer");
    expect(scrubTitle("Java developer, ring 070-000 00 00")).toBe("Java developer");
    expect(scrubTitle("Senior Developer (.NET) - Stockholm")).toBe(
      "Senior Developer (.NET) - Stockholm",
    );
  });
});

describe("sign-offs", () => {
  // Invented names.
  test.each([
    "Med vänliga hälsningar\nAnna Testsson",
    "## Med vänliga hälsningar\n\nAnna Testsson\nRekryterare, Testbolaget",
    "Vänliga hälsningar, Anna Testsson",
    "Mvh Anna",
    "Kind regards,\nAnna von Testsson | Talent Partner",
    "Best regards\nAnna\nBo Testsson",
  ])("names are removed: %j", (text) => {
    const out = redactContacts(`We use Java.\n${text}`);
    expect(out).toContain("We use Java.");
    expect(out).not.toMatch(/Anna|Testsson|Bo /);
  });

  test("the text after a signature stays", () => {
    const out = removeSignOffs("Mvh\nAnna Testsson\nom du har frågor om Java så hör vi av oss.");
    expect(out).toBe("Mvh\nom du har frågor om Java så hör vi av oss.");
  });

  test("ordinary text is untouched", () => {
    const text = "Regards to safety are part of the job.\nJava\nSpring Boot";
    expect(removeSignOffs(text)).toBe(text);
  });
});

test("the database scan sees listed contacts too", () => {
  for (const value of [
    "Business Manager: Testa Testsson",
    "Contact:\nTesta Testsson",
    "Kontakta Testa Testsson",
    "test (at) example.se",
  ]) {
    expect(hasContact(value)).toBe(true);
  }
  expect(hasContact("Contact: Microsoft Azure support")).toBe(false);
  expect(hasContact("Contact Center Agent")).toBe(false);
});
