import { describe, expect, it } from "vitest";
import { mergeAds, type OpenAd } from "./live-set";
import { isPersonName, SOLE_TRADER } from "./sole-trader";
import { isPersonEmployer } from "./verify";

describe("an employer that is a person", () => {
  it.each(["Example, Jane", "EXAMPLE, JANE MARIA", "von Example, Jan Erik"])("is %s", (name) => {
    expect(isPersonName(name)).toBe(true);
  });

  it.each([
    "Ernst & Young, AB",
    "Foo, Inc",
    "Nordea Bank Abp, filial i Sverige",
    "LBS, Lule Building System Aktiebolag",
    "Totalförsvarets Forskningsinstitut, Foi",
    "FORSKNINGSRÅDET F MILJÖ, AREELLA NÄRINGAR OCH SA",
    "IDSS, Information Delivery Systems Sweden AB",
    "Example Consulting",
  ])("is not %s", (name) => {
    expect(isPersonName(name)).toBe(false);
    expect(isPersonEmployer(name)).toBe(false);
  });

  it("is caught by the scan of stored company names", () => {
    expect(isPersonEmployer("Example, Jane")).toBe(true);
    expect(isPersonEmployer(SOLE_TRADER)).toBe(false);
  });

  it("is never merged with another of the same title in another place", () => {
    const open = ["Lund", "Umeå"].map((city, at): OpenAd => ({
      id: `platsbanken:${at}`,
      title: "Developer",
      company: SOLE_TRADER,
      url: `https://example.test/${at}`,
      workplace: "onsite",
      publishedAt: new Date("2026-12-01"),
      locations: [{ city, region: null, country: "SE", area: "europe" }],
    }));
    expect(mergeAds(open)).toHaveLength(2);
    expect(mergeAds(open.map((ad) => ({ ...ad, company: "Acme" })))).toHaveLength(1);
  });
});
