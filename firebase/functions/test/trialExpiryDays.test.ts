import { describe, it, expect } from "vitest";
import { trialDaysLeft, milestoneFor } from "../src/trialExpiryNudge";

// The scheduler runs at 10:00 IST (04:30 UTC).
const RUN = new Date("2026-12-01T04:30:00.000Z"); // 1 Dec 2026, 10:00 IST

describe("trial reminder day wording (IST calendar dates)", () => {
  it("expiry later today says today, not tomorrow", () => {
    const ends = new Date("2026-12-01T12:30:00.000Z"); // 1 Dec 18:00 IST
    expect(trialDaysLeft(ends, RUN)).toBe(0);
    expect(milestoneFor(trialDaysLeft(ends, RUN))?.body).toContain("ends today");
  });
  it("expiry tomorrow says tomorrow", () => {
    const ends = new Date("2026-12-02T12:30:00.000Z"); // 2 Dec 18:00 IST
    expect(trialDaysLeft(ends, RUN)).toBe(1);
    expect(milestoneFor(trialDaysLeft(ends, RUN))?.body).toContain("ends tomorrow");
  });
  it("expired yesterday evening no longer says today", () => {
    const ends = new Date("2026-11-30T12:30:00.000Z"); // 30 Nov 18:00 IST
    expect(trialDaysLeft(ends, RUN)).toBe(-1);
    expect(milestoneFor(trialDaysLeft(ends, RUN))).toBeNull();
  });
  it("expired 2 days ago hits the limited-mode milestone", () => {
    const ends = new Date("2026-11-29T12:30:00.000Z"); // 29 Nov 18:00 IST
    expect(trialDaysLeft(ends, RUN)).toBe(-2);
    expect(milestoneFor(trialDaysLeft(ends, RUN))?.body).toContain("ended 2 days ago");
  });
  it("30 minutes past midnight IST counts as the new day", () => {
    const ends = new Date("2026-12-01T19:00:00.000Z"); // 2 Dec 00:30 IST
    expect(trialDaysLeft(ends, RUN)).toBe(1);
  });
});
