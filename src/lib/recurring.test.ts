import { describe, it, expect } from "vitest";
import { nextNotifyDate } from "./recurring";

describe("nextNotifyDate (audit L-M7)", () => {
  it("returns this month's date at 09:00 local when it is still ahead", () => {
    const out = new Date(nextNotifyDate(20, new Date(2026, 10, 5, 10, 0, 0)));
    expect(out.getFullYear()).toBe(2026);
    expect(out.getMonth()).toBe(10);
    expect(out.getDate()).toBe(20);
    expect(out.getHours()).toBe(9);
  });
  it("rolls to next month when this month's date has passed", () => {
    const out = new Date(nextNotifyDate(5, new Date(2026, 10, 20, 10, 0, 0)));
    expect(out.getMonth()).toBe(11);
    expect(out.getDate()).toBe(5);
  });
  it("rolls across the year boundary", () => {
    const out = new Date(nextNotifyDate(15, new Date(2026, 11, 20, 10, 0, 0)));
    expect(out.getFullYear()).toBe(2027);
    expect(out.getMonth()).toBe(0);
    expect(out.getDate()).toBe(15);
  });
  it("clamps the day to the month length (31st -> 28 Feb)", () => {
    const out = new Date(nextNotifyDate(31, new Date(2027, 1, 1, 10, 0, 0))); // Feb 1: Jan 31 has passed
    expect(out.getMonth()).toBe(1);
    expect(out.getDate()).toBe(28);
  });
  it("mark-paid advance: basing on the current notify_at skips the paid period", () => {
    // Bill notifies on the 20th; the driver paid early on the 5th. The
    // base is the current notify_at (the 20th 09:00), so the next period
    // is the 20th of NEXT month - the paid period's push is skipped.
    const currentNotify = new Date(2026, 10, 20, 9, 0, 0);
    const out = new Date(nextNotifyDate(20, currentNotify));
    expect(out.getMonth()).toBe(11);
    expect(out.getDate()).toBe(20);
  });
});
