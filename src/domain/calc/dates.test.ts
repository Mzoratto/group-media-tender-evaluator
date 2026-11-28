import { describe, expect, it } from "vitest";
import { addMonths, deadlineBucket, daysBetween, formatCalendarDate, noticeDeadline } from "./dates";

describe("noticeDeadline", () => {
  it("counts back across month and year ends", () => {
    expect(noticeDeadline("2027-03-31", 90)).toBe("2026-12-31");
    expect(noticeDeadline("2027-01-15", 30)).toBe("2026-12-16");
    expect(noticeDeadline("2027-06-30", 0)).toBe("2027-06-30");
  });

  it("counts the leap day", () => {
    expect(noticeDeadline("2028-03-01", 1)).toBe("2028-02-29");
    expect(noticeDeadline("2027-03-01", 1)).toBe("2027-02-28");
    expect(noticeDeadline("2028-03-31", 60)).toBe("2028-01-31");
  });
});

describe("deadlineBucket", () => {
  const today = "2026-11-28";
  it.each([
    [-1, "passed"],
    [-400, "passed"],
    [0, "within_90"],
    [90, "within_90"],
    [91, "within_180"],
    [180, "within_180"],
    [181, "later"],
  ] as const)("%i days from today is %s", (days, bucket) => {
    const deadline = new Date(Date.UTC(2026, 10, 28 + days)).toISOString().slice(0, 10);
    expect(daysBetween(today, deadline)).toBe(days);
    expect(deadlineBucket(deadline, today)).toBe(bucket);
  });
});

describe("addMonths", () => {
  it("keeps the day, or takes the month's last day when it has none", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-28", 24)).toBe("2028-11-28");
    expect(addMonths("2027-03-31", -1)).toBe("2027-02-28");
  });
});

describe("formatCalendarDate", () => {
  it("writes the calendar date with no time zone shift", () => {
    expect(formatCalendarDate("2027-02-12")).toBe("12 Feb 2027");
    expect(formatCalendarDate("2026-12-31")).toBe("31 Dec 2026");
  });
});
