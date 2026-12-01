import { describe, it, expect } from "vitest";
import { nextMonthlyNotifyAt, notifyInstant, notifyQueryBounds, isDueNow } from "../src/notifyTime";

// 2 Nov 2026, 04:30 IST = 1 Nov 23:00 UTC (Altaf's 04:28 test).
const now = new Date("2026-11-01T23:00:00.000Z");

describe("notifyInstant", () => {
  it("reads chat's UTC ISO value as is", () => {
    expect(notifyInstant("2026-11-01T22:58:00.000Z")?.toISOString()).toBe("2026-11-01T22:58:00.000Z");
  });
  it("reads a page's naive value as IST", () => {
    expect(notifyInstant("2026-11-02T04:28:00")?.toISOString()).toBe("2026-11-01T22:58:00.000Z");
    expect(notifyInstant("2026-11-02T04:28")?.toISOString()).toBe("2026-11-01T22:58:00.000Z");
  });
  it("reads a date-only value as 09:00 IST", () => {
    expect(notifyInstant("2026-11-02")?.toISOString()).toBe("2026-11-02T03:30:00.000Z");
  });
  it("honours an explicit offset", () => {
    expect(notifyInstant("2026-11-02T04:28:00+05:30")?.toISOString()).toBe("2026-11-01T22:58:00.000Z");
  });
  it("reads a Firestore Timestamp", () => {
    expect(notifyInstant({ toDate: () => new Date("2026-11-01T22:58:00.000Z") })?.toISOString()).toBe("2026-11-01T22:58:00.000Z");
  });
  it("rejects junk", () => {
    expect(notifyInstant("kal subah")).toBeNull();
    expect(notifyInstant(null)).toBeNull();
    expect(notifyInstant(42)).toBeNull();
  });
});

describe("isDueNow", () => {
  it("chat reminder for 04:28 IST is due at 04:30 IST", () => {
    expect(isDueNow("2026-11-01T22:58:00.000Z", now)).toBe(true);
  });
  it("page reminder for 04:28 IST is due at 04:30 IST (was 5h30m late)", () => {
    expect(isDueNow("2026-11-02T04:28:00", now)).toBe(true);
  });
  it("page reminder for 04:35 IST is not due yet at 04:30 IST", () => {
    expect(isDueNow("2026-11-02T04:35:00", now)).toBe(false);
  });
  it("items older than 24h are not sent", () => {
    expect(isDueNow("2026-10-31T22:00:00.000Z", now)).toBe(false);
  });
});

describe("notifyQueryBounds", () => {
  it("string range fetches both shapes for the same due item", () => {
    const { from, to } = notifyQueryBounds(now);
    for (const v of ["2026-11-01T22:58:00.000Z", "2026-11-02T04:28:00"]) {
      expect(v >= from && v <= to).toBe(true);
    }
  });
});

describe("nextMonthlyNotifyAt (audit L-M7)", () => {
  it("advances a UTC-ISO monthly bill to the same slot next month", () => {
    // 09:00 IST on the 1st = 03:30:00.000Z
    expect(nextMonthlyNotifyAt("2026-11-01T03:30:00.000Z", 1, new Date("2026-11-01T04:00:00.000Z")))
      .toBe("2026-12-01T03:30:00.000Z");
  });
  it("advances a naive-IST bill and returns the UTC ISO form", () => {
    expect(nextMonthlyNotifyAt("2026-11-20T09:00", 20, new Date("2026-11-21T00:00:00.000Z")))
      .toBe("2026-12-20T03:30:00.000Z");
  });
  it("clamps the day to the month length (31st -> 28 Feb 2027)", () => {
    expect(nextMonthlyNotifyAt("2027-01-31T03:30:00.000Z", 31, new Date("2027-02-01T00:00:00.000Z")))
      .toBe("2027-02-28T03:30:00.000Z");
  });
  it("is strictly after: a candidate equal to `after` rolls to next month", () => {
    expect(nextMonthlyNotifyAt("2026-11-01T03:30:00.000Z", 1, new Date("2026-11-01T03:30:00.000Z")))
      .toBe("2026-12-01T03:30:00.000Z");
  });
  it("falls back to the current value's IST day when due_day is missing", () => {
    expect(nextMonthlyNotifyAt("2026-11-05T03:30:00.000Z", null, new Date("2026-11-06T00:00:00.000Z")))
      .toBe("2026-12-05T03:30:00.000Z");
  });
  it("returns null for an unreadable current value", () => {
    expect(nextMonthlyNotifyAt("not a date", 1, new Date())).toBeNull();
  });
});
