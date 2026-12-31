import { describe, expect, test } from "vitest";
import { findContacts, redactContacts } from "./scrub";
import { hasContact } from "./verify";

// Made-up numbers in the forms of several countries.
describe("phone numbers of the world", () => {
  test.each([
    "+1 555 000 0000",
    "1-800-000-0000",
    "1 (555) 000-0000",
    "+91 90000 00001",
    "90000 00001",
    "9000000001",
    "+61 400 000 000",
    "0400 000 000",
    "(02) 0000 0000",
    "1300 000 000",
    "+81 3-0000-0000",
    "03-0000-0000",
    "090-0000-0000",
    "０９０－００００－００００",
    "+82 10-0000-0000",
    "010-0000-0000",
    "+65 9000 0000",
    "+852 9000 0000",
    "130 0000 0000",
    "(11) 90000-0000",
    "+49 (0)30 000000",
  ])("finds %s", (value) => {
    expect(findContacts(`Reach us: ${value} today`)).not.toEqual([]);
    expect(redactContacts(`Reach us: ${value} today`)).toBe("Reach us: today");
    expect(hasContact(`Reach us: ${value} today`)).toBe(true);
  });

  test.each([
    "Salary 90,000 - 120,000 USD.",
    "Salary $90000-100000 per year.",
    "₹ 8000000 - 9000000 a year.",
    "CTC 70000 90000.",
    "JPY 6000000-9000000.",
    "Version 10.15.7 and 2024.1.3.",
    "In 2019 2020 2021 we grew.",
    "Over 9000000000.5 events.",
    "Founded 1998-2026, 1800 people.",
    "Ticket 1300000000000.",
    "Python 3.12, Java 17 21, ES2022.",
    "https://jobs.lever.co/example/90000000-0000-0000-0000-000000000000",
  ])("leaves %s alone", (value) => {
    expect(findContacts(value)).toEqual([]);
    expect(hasContact(value)).toBe(false);
  });
});
