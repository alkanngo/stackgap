import { describe, expect, test } from "vitest";
import { lineSummary, mayBeIt, parseAd, type RawAd } from "./record";
import { scrubContacts } from "./scrub";
import { IT_FIELD, IT_OCCUPATIONS, itOccupationsFrom } from "./taxonomy";

// Every record and sentence here is hand-written test input, not a real ad.
const it_ = { conceptIds: new Set(["occ-it"]), legacyIds: new Set(["100"]) };
const nulls = { concept_id: null, label: null, legacy_ams_taxonomy_id: null };
const concept = (concept_id: string | null, legacy_ams_taxonomy_id: string | null = null) => ({
  concept_id,
  label: "x",
  legacy_ams_taxonomy_id,
});

/** 2016-2019: only the legacy occupation id. */
const legacy = (id: unknown, date: string, occupation = "100"): RawAd => ({
  id,
  headline: "Test title",
  publication_date: date,
  occupation_field: nulls,
  occupation: { ...nulls, legacy_ams_taxonomy_id: occupation },
  employer: { name: "Test AB" },
  description: { text: "Test-only sentence about Java." },
});

describe("record shapes", () => {
  const parse = (raw: RawAd) => {
    const line = JSON.stringify(raw);
    return mayBeIt(line, it_) ? parseAd(JSON.parse(line) as RawAd, it_) : null;
  };

  test("2016: no id, date only, legacy occupation id", () => {
    const ad = parse(legacy(null, "2016-10-21"))!;
    expect(ad.id).toMatch(/^h:[0-9a-f]{24}$/);
    expect(ad).toMatchObject({ publicationMonth: "2016-10", company: "Test AB" });
    expect(parse(legacy(null, "2016-10-21", "999"))).toBeNull();
  });

  test("2016: the content id separates places and dates, and repeats otherwise", () => {
    const base = legacy(null, "2016-10-21");
    const id = (raw: RawAd) => parse(raw)!.id;
    expect(id(base)).toBe(id({ ...base }));
    expect(id(base)).not.toBe(id({ ...base, workplace_address: { municipality_code: "0180" } }));
    expect(id(base)).not.toBe(id({ ...base, publication_date: "2016-10-22" }));
  });

  test("2017 string ids, 2018 numeric ids and comma-fraction timestamps", () => {
    expect(parse(legacy("0017-1", "2017-11-24"))!.id).toBe("0017-1");
    expect(parse(legacy(21223184, "2018-01-01 00:00:00,000000000"))).toMatchObject({
      id: "21223184",
      publicationMonth: "2018-01",
    });
  });

  test("2020: occupation_field object with a concept id decides", () => {
    const raw = {
      ...legacy("1", "2020-01-01 00:00:00,000000000"),
      occupation_field: concept(IT_FIELD, "3"),
      occupation: concept("other", "999"),
    };
    expect(parse(raw)).toMatchObject({ byField: true, byOccupation: false });
    // Own field says something else: the occupation name does not overrule it.
    const other = {
      ...raw,
      occupation_field: concept("another-field"),
      occupation: concept("occ-it"),
    };
    expect(mayBeIt(JSON.stringify(other), it_)).toBe(true);
    expect(parse(other)).toBeNull();
  });

  test("2023 onwards: lists, any entry in the field counts", () => {
    const raw = {
      ...legacy("abc", "2023-12-30T00:01:34"),
      occupation_field: [concept("another-field"), concept(IT_FIELD)],
      occupation: [concept("occ-it")],
    };
    expect(parse(raw)).toMatchObject({ publicationMonth: "2023-12", byField: true });
  });

  test("no field: falls back to the occupation concept", () => {
    const raw = {
      ...legacy("2", "2026-05-02T00:00:00"),
      occupation_field: [],
      occupation: [concept("occ-it")],
    };
    expect(parse(raw)).toMatchObject({ byField: null, byOccupation: true });
  });

  test("null fields and missing dates are not IT ads", () => {
    const empty = { ...legacy("3", "2019-01-01"), occupation: nulls };
    expect(parse(empty)).toBeNull();
    expect(lineSummary(JSON.stringify(empty))).toEqual({ month: "2019-01", classified: false });
    expect(parse({ ...legacy("4", ""), publication_date: null })).toBeNull();
  });

  test("text falls back to the formatted description", () => {
    const raw = {
      ...legacy("5", "2019-02-01"),
      description: { text: "", text_formatted: "<p>Test <b>Java</b></p>" },
    };
    expect(parse(raw)!.text).toMatch(/^Test\s+Java/);
  });
});

describe("scrubbing before caching", () => {
  test("removes emails, phone numbers and named contacts but keeps the rest", () => {
    const out = scrubContacts(
      "Vi använder Java och React.Frågor besvaras av Anna Testsson på 070-123 45 67 eller anna@example.test",
    );
    expect(out).toContain("Java och React");
    expect(out).not.toMatch(/Testsson|070|@/);
  });

  test("removes name lines under a contact heading", () => {
    const out = scrubContacts("Kontakt\nAnna Testsson, chef\nVi söker en utvecklare.");
    expect(out).toBe("Vi söker en utvecklare.");
  });
});

describe("taxonomy", () => {
  test("uses a replacement's field for a concept without one", () => {
    const inField = { broader: [{ broader: [{ id: IT_FIELD }] }] };
    expect(
      itOccupationsFrom([
        { id: "a", deprecated_legacy_id: "20", ...inField },
        { id: "b", deprecated_legacy_id: "3", broader: [], replaced_by: [inField] },
        { id: "c", deprecated_legacy_id: "4", broader: [] },
      ]),
    ).toEqual({ conceptIds: ["a", "b"], legacyIds: ["3", "20"] });
  });

  test("the committed snapshot has both kinds of id", () => {
    expect(IT_OCCUPATIONS.conceptIds.size).toBeGreaterThan(50);
    // "Driftledare, IT", a legacy occupation name seen in the 2019 file.
    expect(IT_OCCUPATIONS.legacyIds.has("3097")).toBe(true);
  });
});
