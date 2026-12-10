import { describe, expect, it } from "vitest";
import {
  billCheckpointSource,
  billDueDate,
  checkpointProgress,
  checkpointSources,
  cycleKeyOf,
  debtCheckpointSource,
  debtDueDay,
  dueCheckpointNotices,
  nextDueDate,
  progressFor,
  sumSetAsides,
  weeksLeft,
} from "./emiCheckpoint";

// Local-time constructor so tests are timezone-independent.
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12, 0, 0);

describe("nextDueDate", () => {
  it("keeps a due day later this month", () => {
    expect(nextDueDate(10, d(2026, 12, 9))).toBe("2026-12-10");
  });

  it("counts the due day itself as still open", () => {
    expect(nextDueDate(9, d(2026, 12, 9))).toBe("2026-12-09");
  });

  it("rolls a passed due day into next month", () => {
    expect(nextDueDate(8, d(2026, 12, 9))).toBe("2027-01-08");
  });

  it("clamps the 31st to the month's length (28 Feb, not 3 Mar)", () => {
    expect(nextDueDate(31, d(2027, 2, 1))).toBe("2027-02-28");
  });

  it("keeps the 31st in months that have it", () => {
    expect(nextDueDate(31, d(2027, 1, 30))).toBe("2027-01-31");
  });

  it("treats junk input as the 1st", () => {
    expect(nextDueDate(NaN, d(2026, 12, 9))).toBe("2027-01-01");
  });
});

describe("debtDueDay", () => {
  it("reads the day-of-month of start_date", () => {
    expect(debtDueDay("2025-11-10")).toBe(10);
  });

  it("falls back to the 1st for a missing/bad start_date", () => {
    expect(debtDueDay(null)).toBe(1);
    expect(debtDueDay("not-a-date")).toBe(1);
  });
});

describe("billDueDate", () => {
  it("uses the notify_at date when present", () => {
    expect(billDueDate({ due_day: 5, notify_at: "2027-01-05T09:00:00" }, d(2026, 12, 20))).toBe("2027-01-05");
  });

  it("computes from due_day when notify_at is missing", () => {
    expect(billDueDate({ due_day: 5, notify_at: null }, d(2026, 12, 20))).toBe("2027-01-05");
  });
});

describe("checkpointSources", () => {
  it("takes active debts with an EMI and active bills, skips the rest", () => {
    const today = d(2026, 12, 9);
    const sources = checkpointSources(
      [
        { id: "d1", name: "Car Loan", emi_amount: 16000, is_active: true, start_date: "2025-11-10" },
        { id: "d2", name: "Old Loan", emi_amount: 5000, is_active: false, start_date: "2025-01-15" },
        { id: "d3", name: "No EMI", emi_amount: null, is_active: true, start_date: "2025-01-15" },
        { id: "d4", name: "Legacy No Flag", emi_amount: 2000, start_date: "2025-01-20" },
      ],
      [
        { id: "b1", name: "Room Rent", amount: 3500, is_active: true, due_day: 5, notify_at: "2027-01-05T09:00:00" },
        { id: "b2", name: "Old Bill", amount: 999, is_active: false, due_day: 7, notify_at: null },
      ],
      today,
    );
    expect(sources.map((s) => s.id)).toEqual(["d1", "d4", "b1"]);
    expect(sources[0]).toMatchObject({ kind: "debt", amount: 16000, dueDay: 10, dueDate: "2026-12-10" });
    expect(sources[2]).toMatchObject({ kind: "bill", amount: 3500, dueDate: "2027-01-05" });
  });
});

describe("sumSetAsides", () => {
  const entries = [
    { id: "e1", source_type: "debt", source_id: "d1", amount: 5000, cycle: "2026-12" },
    { id: "e2", source_type: "debt", source_id: "d1", amount: "4000", cycle: "2026-12" },
    { id: "e3", source_type: "debt", source_id: "d1", amount: 7000, cycle: "2027-01" },
    { id: "e4", source_type: "bill", source_id: "d1", amount: 999, cycle: "2026-12" },
    { id: "e5", source_type: "debt", source_id: "d2", amount: 888, cycle: "2026-12" },
  ];

  it("sums only the matching kind, id and cycle", () => {
    expect(sumSetAsides(entries, "debt", "d1", "2026-12")).toBe(9000);
  });

  it("a new cycle starts from zero", () => {
    expect(sumSetAsides(entries, "debt", "d2", "2027-02")).toBe(0);
  });
});

describe("weeksLeft", () => {
  it("due today is 1 week", () => {
    expect(weeksLeft(d(2026, 12, 9), "2026-12-09")).toBe(1);
  });

  it("due in 7 days is 1, in 8 days is 2", () => {
    expect(weeksLeft(d(2026, 12, 9), "2026-12-16")).toBe(1);
    expect(weeksLeft(d(2026, 12, 9), "2026-12-17")).toBe(2);
  });

  it("a bad date degrades to 1 instead of NaN", () => {
    expect(weeksLeft(d(2026, 12, 9), "junk")).toBe(1);
  });
});

describe("progressFor", () => {
  const source = { kind: "debt" as const, id: "d1", name: "Car Loan", amount: 16000, dueDay: 10, dueDate: "2027-01-10" };

  it("computes remaining and the weekly target from the cycle's entries", () => {
    const entries = [
      { id: "e1", source_type: "debt", source_id: "d1", amount: 9000, cycle: "2027-01" },
      { id: "e2", source_type: "debt", source_id: "d1", amount: 5000, cycle: "2026-12" },
    ];
    const p = progressFor(source, entries, d(2026, 12, 28));
    expect(p.setAside).toBe(9000);
    expect(p.remaining).toBe(7000);
    // 2026-12-28 -> 2027-01-10 is 13 days = 2 weeks.
    expect(p.weeksLeft).toBe(2);
    expect(p.weeklyTarget).toBe(3500);
    expect(p.percent).toBeCloseTo(56.25);
  });

  it("floors remaining at 0 and reports the target met", () => {
    const entries = [{ id: "e1", source_type: "debt", source_id: "d1", amount: 20000, cycle: "2027-01" }];
    const p = progressFor(source, entries, d(2026, 12, 28));
    expect(p.remaining).toBe(0);
    expect(p.weeklyTarget).toBe(0);
    expect(p.percent).toBe(100);
  });
});

describe("checkpointProgress", () => {
  it("sorts soonest due first", () => {
    const today = d(2026, 12, 9);
    const sources = checkpointSources(
      [{ id: "d1", name: "Car Loan", emi_amount: 16000, is_active: true, start_date: "2025-11-10" }],
      [{ id: "b1", name: "Rent", amount: 3500, is_active: true, due_day: 5, notify_at: "2027-01-05T09:00:00" }],
      today,
    );
    const rows = checkpointProgress(sources, [], today);
    expect(rows.map((r) => r.id)).toEqual(["d1", "b1"]); // 2026-12-10 before 2027-01-05
    expect(cycleKeyOf(rows[0].dueDate)).toBe("2026-12");
  });
});

describe("source builders", () => {
  it("debtCheckpointSource returns null without an active EMI", () => {
    expect(debtCheckpointSource({ id: "d", emi_amount: 0, is_active: true, start_date: "2025-01-10" })).toBeNull();
    expect(debtCheckpointSource({ id: "d", emi_amount: 100, is_active: false, start_date: "2025-01-10" })).toBeNull();
  });

  it("billCheckpointSource returns null when inactive or empty", () => {
    expect(billCheckpointSource({ id: "b", amount: 0, is_active: true, due_day: 5 })).toBeNull();
    expect(billCheckpointSource({ id: "b", amount: 100, is_active: false, due_day: 5 })).toBeNull();
  });
});

describe("dueCheckpointNotices", () => {
  const today = d(2026, 12, 9);
  const sources = checkpointSources(
    [{ id: "d1", name: "Car loan", emi_amount: 10000, is_active: true, start_date: "2025-01-10" }],
    [{ id: "b1", name: "Rent", amount: 5000, is_active: true, due_day: 25 }],
    today,
  );

  it("counts a checkpoint due inside the window", () => {
    // Car loan is due 10 Dec, one day away.
    expect(dueCheckpointNotices(sources, [], today).map((r) => r.id)).toEqual(["d1"]);
  });

  it("stays quiet for a due date later in the month", () => {
    // Rent is due 25 Dec, sixteen days away.
    expect(dueCheckpointNotices(sources, [], today).some((r) => r.id === "b1")).toBe(false);
  });

  it("stays quiet once the money is fully set aside", () => {
    const entries = [{ id: "s1", source_type: "debt", source_id: "d1", amount: 10000, cycle: "2026-12" }];
    expect(dueCheckpointNotices(sources, entries, today)).toEqual([]);
  });

  it("still counts a partly funded checkpoint", () => {
    const entries = [{ id: "s1", source_type: "debt", source_id: "d1", amount: 4000, cycle: "2026-12" }];
    const rows = dueCheckpointNotices(sources, entries, today);
    expect(rows.map((r) => r.id)).toEqual(["d1"]);
    expect(rows[0].remaining).toBe(6000);
  });

  it("takes a wider window when asked", () => {
    expect(dueCheckpointNotices(sources, [], today, 30).map((r) => r.id)).toEqual(["d1", "b1"]);
  });
});
