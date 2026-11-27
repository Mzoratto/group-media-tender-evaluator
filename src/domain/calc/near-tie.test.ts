import { describe, expect, it } from "vitest";
import { formatPct } from "./format";
import { dec } from "./money";
import { compareBestToNext } from "./near-tie";

const one = dec("1");

describe("compareBestToNext", () => {
  it("low scenario: the two networks differ by 0.08%, below a 1% tolerance, so they are effectively equal", () => {
    const result = compareBestToNext(
      [
        { id: "tessaride", total: dec("8321433.34") },
        { id: "ombrevale", total: dec("8314968.31") },
      ],
      one,
    );
    expect(result?.kind).toBe("near_tie");
    expect(result?.kind !== "only" && result?.diffEur.toString()).toBe("6465.03");
    expect(result?.kind !== "only" && result && formatPct(result.diffPct, 2)).toBe("0.08%");
    expect(result?.bestId).toBe("ombrevale");
  });

  it("names a clear winner when the difference reaches the tolerance, with the gap in EUR and %", () => {
    const result = compareBestToNext(
      [
        { id: "a", total: dec("102") },
        { id: "b", total: dec("100") },
      ],
      one,
    );
    expect(result).toMatchObject({ kind: "clear", bestId: "b", nextId: "a" });
    expect(result?.kind === "clear" && [result.diffEur.toString(), result.diffPct.toString()]).toEqual(["2", "2"]);
  });

  it("a difference exactly at the tolerance is not below it", () => {
    expect(compareBestToNext([{ id: "a", total: dec("101") }, { id: "b", total: dec("100") }], one)?.kind).toBe("clear");
  });

  it("identical totals are always effectively equal, even with a 0% tolerance", () => {
    expect(compareBestToNext([{ id: "a", total: dec("100") }, { id: "b", total: dec("100") }], dec("0"))?.kind).toBe("near_tie");
  });

  it("only one option: nothing to compare", () => {
    expect(compareBestToNext([{ id: "a", total: dec("5") }], one)).toEqual({ kind: "only", bestId: "a" });
    expect(compareBestToNext([], one)).toBeNull();
  });
});
