import { describe, expect, test } from "vitest";
import { LIVE_REGIONS, REGIONS } from "../contract/core";
import { REGION_NAMES, areaOfCountry, inRegion, parseRegion, regionBits } from "./regions";

describe("regions", () => {
  test("every region has a name", () => {
    expect(Object.keys(REGION_NAMES)).toEqual([...REGIONS]);
    expect(LIVE_REGIONS).not.toContain("worldwide");
  });

  test("an unknown value in the URL is Worldwide", () => {
    for (const region of REGIONS) expect(parseRegion(region)).toBe(region);
    for (const value of [undefined, null, "", "Europe", "mars", 3, []]) {
      expect(parseRegion(value)).toBe("worldwide");
    }
    expect(parseRegion(["sweden", "europe"])).toBe("sweden");
  });

  test("countries lie in areas", () => {
    for (const code of ["US", "CA", "MX"]) expect(areaOfCountry(code)).toBe("north-america");
    for (const code of ["SE", "GB", "CH", "NO", "UA", "TR"]) {
      expect(areaOfCountry(code)).toBe("europe");
    }
    for (const code of ["IN", "SG", "JP", "AU", "NZ", "FJ"]) {
      expect(areaOfCountry(code)).toBe("asia-pacific");
    }
    for (const code of ["RU", "BR", "ZA", "IL", "AE", "KZ"]) {
      expect(areaOfCountry(code)).toBe("elsewhere");
    }
    expect(areaOfCountry(null)).toBeNull();
  });

  test("an ad stands in the regions of its bits, and always in Worldwide", () => {
    expect(regionBits(["europe", "sweden", "remote"])).toBe(2 + 4 + 16);
    expect(regionBits(["north-america", "asia-pacific"])).toBe(1 + 8);
    expect(regionBits(["elsewhere", "unknown"])).toBe(0);
    expect(inRegion(0, "worldwide")).toBe(true);
    expect(inRegion(0, "europe")).toBe(false);
    expect(inRegion(6, "sweden")).toBe(true);
    expect(inRegion(6, "remote")).toBe(false);
  });
});
