import { describe, expect, it } from "vitest";
import { paginate } from "./paging";

const items = Array.from({ length: 53 }, (_, i) => i + 1);

describe("paginate", () => {
  it("gives the requested page with its position in the whole list", () => {
    expect(paginate(items, 2, 25)).toEqual({ items: items.slice(25, 50), page: 2, pages: 3, total: 53, first: 26, last: 50 });
  });

  it("gives a short last page", () => {
    expect(paginate(items, 3, 25)).toMatchObject({ items: [51, 52, 53], page: 3, first: 51, last: 53 });
  });

  it("keeps a page number outside the range inside it", () => {
    expect(paginate(items, 9, 25).page).toBe(3);
    expect(paginate(items, 0, 25).page).toBe(1);
    expect(paginate(items, Number.NaN, 25).page).toBe(1);
  });

  it("has one empty page when nothing matches", () => {
    expect(paginate([], 4, 25)).toEqual({ items: [], page: 1, pages: 1, total: 0, first: 0, last: 0 });
  });
});
