import { describe, expect, it } from "vitest";
import { pickContractCount } from "./contract-count";

const counts = { contracts: 10, contractsByCountry: { PL: 2, CZ: 2, RO: 2, SK: 1, HR: 1, ME: 1, LT: 1 } };

describe("pickContractCount (sidebar Contracts badge)", () => {
  it("follows an explicit ?country= on /contracts", () => {
    expect(pickContractCount(counts, "/contracts", "SK", "PL")).toBe(1);
    expect(pickContractCount(counts, "/contracts", "all", "PL")).toBe(10);
  });

  it("falls back to the home country, else the total", () => {
    expect(pickContractCount(counts, "/contracts", null, "PL")).toBe(2);
    expect(pickContractCount(counts, "/contracts", null, null)).toBe(10);
  });

  it("ignores ?country= outside /contracts and shows all for an unknown code", () => {
    expect(pickContractCount(counts, "/tenders/x", "CZ", null)).toBe(10);
    expect(pickContractCount(counts, "/tenders/x", "CZ", "PL")).toBe(2);
    expect(pickContractCount(counts, "/contracts", "XX", "PL")).toBe(10);
  });

  it("counts 0 for a country without active contracts", () => {
    expect(pickContractCount({ contracts: 3, contractsByCountry: { CZ: 3 } }, "/contracts", "PL", null)).toBe(0);
  });
});
